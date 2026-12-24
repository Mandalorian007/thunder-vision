# Devices

Thunder Vision runs as two processes:

- A **device** owns one machine's tmux: it lists sessions, attaches
  terminals, lists folders, takes uploads, and reads its projects' status
  pages and maps. It serves nothing to a browser. Port 7710.
- The **hub** serves the pages and relays everything to devices. It holds no
  tmux state of its own, and reaches even its own machine's sessions through
  the device running beside it. Port 7700.

One machine is the hub. Every machine whose sessions you want in the sidebar
runs a device, the hub's machine included; `pnpm release` sets up both there.

```
browser ──▶ tailscale serve ──▶ hub (127.0.0.1:7700)
                                 ├──▶ device (127.0.0.1:7710)         this machine
                                 └──▶ tailscale serve ──▶ device      another machine
```

In the pages, each session row and the bar above the terminal show the
machine the session is on. The palette asks where to start a new session
when more than one machine is online, and a machine that is asleep or off
shows as one greyed row until it's back.

## Add a machine

On the new machine (say a laptop), with Node 22+, pnpm, tmux, git and
Tailscale installed, and signed in to the same tailnet as you:

**1. Get the code.**

```sh
git clone https://github.com/Mandalorian007/thunder-vision && cd thunder-vision
pnpm install
```

**2. Tell it it's a device.** Create `~/.thunder-vision/config.toml`:

```toml
role = "device"
name = "laptop"          # what the sidebar calls it
```

**3. Give it the hub's secret.** Copy the file rather than pasting the value
around:

```sh
mkdir -p ~/.thunder-vision
scp <hub-machine>:.thunder-vision/device-secret ~/.thunder-vision/device-secret
chmod 600 ~/.thunder-vision/device-secret
```

**4. Start it and put it on the tailnet.**

```sh
pnpm release
tailscale serve --bg --https=7710 http://127.0.0.1:7710
tailscale serve status        # must say "(tailnet only)"
```

**5. Tell the hub.** On the hub's machine, add it to
`~/.thunder-vision/config.toml`, one line per machine:

```toml
[devices]
laptop = "https://<laptop>.<tailnet>.ts.net:7710"
```

and restart the hub:

```sh
launchctl kickstart -k gui/$(id -u)/local.thunder-vision   # or your launchd_label
```

The laptop's sessions appear within a couple of seconds. The name before `=`
is what the hub calls the device, so it wins over the device's own `name`.

To update a device later: `git pull && pnpm release` on it. To remove one,
delete its line on the hub and restart the hub.

## Who gets in

A device gives a shell to whoever it answers, so it answers only the hub:

- It listens on `127.0.0.1`; `tailscale serve` is the way in from elsewhere.
- Every request needs the shared secret. The hub makes it on first start at
  `~/.thunder-vision/device-secret` (mode 600). Set `device.secret` in every
  machine's config file instead if you'd rather manage it yourself.
- Anything a browser sends is refused: a request with an `Origin` or
  `Sec-Fetch-Site` header gets 403, so no page can drive a device even with
  the secret.
- Funnel requests and unknown host names are refused, as on the hub.
- With `allowed_logins` set on the device, a request through
  `tailscale serve` must come from a machine signed in as one of those
  logins. A tagged machine has no login, so leave the hub signed in as you.

To change the secret, replace the file (or the setting) on every machine and
restart the agents.

## What stays on the hub

Plan usage and the mic run on the hub: usage is the hub's Claude login, and
speech is transcribed there before the text is typed into whichever device
the session is on. Uploads go to the device the session is on, since that is
where the path has to exist. Each device has its own `root` for the palette, and
makes the [maps](maps.md) of its own repos. Status pages and maps from every
device come through the hub's second port, so only the hub needs that
`tailscale serve` line.

## Versions

Hub and device speak a small versioned protocol (`DEVICE_PROTOCOL` in
`src/lib/devices.ts`). A device on another version shows as "needs an update"
instead of misbehaving: `git pull && pnpm release` on the older machine. One
that is only missing a newer feature keeps working, and that view says it
needs an update.
