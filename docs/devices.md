# Devices

Thunder Vision runs as two processes:

- A **device** owns one machine's projects and tmux: it lists both, attaches
  terminals, takes uploads, and reads its projects' status pages and maps. It
  serves nothing to a browser. Port 7710.
- The **hub** serves the pages and relays everything to devices. It holds no
  tmux state of its own, and reaches even its own machine's sessions through
  the device running beside it. Port 7700.

One machine is the hub. Every machine whose projects you want in the sidebar
runs a device, the hub's machine included; `pnpm release` sets up both there.

```
browser ──▶ tailscale serve ──▶ hub (127.0.0.1:7700)
                                 ├──▶ device (127.0.0.1:7710)         this machine
                                 └──▶ tailscale serve ──▶ device      another machine
```

A project shows which machine it is on, and its terminal always runs there. The
same repo on two machines is two projects. While a machine is asleep or off,
its projects are dimmed and have no terminal, and one greyed row says so.

**Devices…** in the menu behind your picture lists every machine: whether it's
up or when it was last seen, whether it runs the hub's version, its load, and
how much is on it. That is also where you add, update, rename and remove one.

## Add a machine

The new machine needs macOS, Node 22+, pnpm, tmux, git and Tailscale, signed in
to the same tailnet as you.

1. Open Thunder Vision at its `https://….ts.net` address, then **Devices… → Add
   a machine**. It shows a command with a code that works once, for 30 minutes.
2. Paste the command in a terminal on the new machine.

The command clones this repo to `~/.thunder-vision/source`, and `pnpm pair` does
the rest: it asks the hub whether the code and name are good, writes a
`config.toml` with `role = "device"` if there is none, makes a secret, runs
`pnpm release`, puts port 7710 on the tailnet, and gives the hub its address and
secret. The hub keeps them once the machine has answered. Projects appear within
a couple of seconds.

Running it again with a new code is safe: the machine keeps its name on the hub
and gets a new secret. A machine set up as a hub is left alone until you change
its `role`. To pick the name, add it at the end: `pnpm pair <hub> <code> laptop`.

**Rename** changes only what the hub calls the machine. **Remove** makes the hub
forget its address and secret; the projects and sessions on it are untouched.

### By hand

A machine can also be listed in the hub's `~/.thunder-vision/config.toml`, for
instance one that isn't a Mac:

```toml
[devices]
laptop = "https://<laptop>.<tailnet>.ts.net:7710"
```

These share the hub's own secret, so copy `~/.thunder-vision/device-secret` to
the machine (mode 600), set `role = "device"` there, start it, run
`tailscale serve --bg --https=7710 http://127.0.0.1:7710`, and restart the hub.
They are renamed and removed in that file, not on the page.

## Update a machine

A push deploys only the hub's machine. When another one runs a different commit
than the hub, its row in **Devices…** says so and has an **Update** button. It
runs `git pull --ff-only && pnpm install && pnpm release` in a tmux session on
that machine, called `update-thunder-vision`, in the checkout it was last
released from. **Watch** shows it. The session closes by itself when all went
well, and stays open under the error when not. A checkout with uncommitted
changes is refused.

A device from before this button existed has to be updated there once, with
`git pull && pnpm release`.

## Who gets in

A device gives a shell to whoever it answers, so it answers only the hub:

- It listens on `127.0.0.1`; `tailscale serve` is the way in from elsewhere.
- Every request needs that machine's secret. Each makes its own, in
  `~/.thunder-vision/device-secret`; the hub keeps those of the machines added
  from the page in `~/.thunder-vision/devices.json` (both mode 600). One
  machine's secret opens no other, except among those listed by hand, which
  share the hub's.
- A machine joins only with the code from the page: it works once, for 30
  minutes, and is void after ten wrong tries. The hub takes only an
  `https://….ts.net` address, and no join from a browser.
- Anything a browser sends is refused: a request with an `Origin` or
  `Sec-Fetch-Site` header gets 403, so no page can drive a device even with
  the secret.
- Funnel requests and unknown host names are refused, as on the hub.
- With `allowed_logins` set on the device, a request through
  `tailscale serve` must come from a machine signed in as one of those
  logins. A tagged machine has no login, so leave the hub signed in as you.

To change a machine's secret, pair it again. Removing a machine makes the hub
forget its secret; the machine itself never had one that opens the hub.

## What stays on the hub

Plan usage and the mic run on the hub: usage is the hub's Claude login, and
speech is transcribed there before the text is typed into whichever device
the session is on. Uploads go to the device the session is on, since that is
where the path has to exist. Each device has its own `root` and `agent`, and
makes the [maps](maps.md) of its own repos. Status pages and maps from every
device come through the hub's second port, so only the hub needs that
`tailscale serve` line.

## Versions

Hub and device speak a small versioned protocol (`DEVICE_PROTOCOL` in
`src/shared/devices.ts`). A device on another version shows as "needs an update"
instead of misbehaving: [update](#update-a-machine) the older one. One
that is only missing a newer feature keeps working, and that view says it
needs an update.
