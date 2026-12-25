// Lends this machine's projects to a hub on another one:
//   pnpm pair https://<hub>.<tailnet>.ts.net:7700 <code> [name]
// The hub's Devices panel shows the whole command. This makes the machine a
// device, releases it, puts it on the tailnet, and gives the hub its address
// and a secret made here. Safe to run again.
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { stringify } from "smol-toml";
import { configPath, readConfig } from "../src/server/config.mjs";

const [hubArg, code, nameArg] = process.argv.slice(2);
const fail = (why) => {
  console.error(`✗ ${why}`);
  process.exit(1);
};
const step = (what) => console.log(`→ ${what}`);

const hub = URL.parse(hubArg ?? "")?.origin;
if (!hub?.startsWith("http") || !code) {
  console.error("usage: pnpm pair <hub address> <code> [name]");
  process.exit(2);
}

/** Asks the hub to join; without a secret, only whether it would let us. */
async function ask(body) {
  let res;
  try {
    res = await fetch(`${hub}/api/devices/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    fail(`Can't reach ${hub}. Is this machine on the same tailnet?`);
  }
  const text = await res.text();
  let reply = {};
  try {
    reply = JSON.parse(text);
  } catch {}
  if (!res.ok) fail(reply.error ?? (text.slice(0, 200) || `${res.status}`));
  return reply;
}

/** The CLI on PATH, or the one inside the Mac app. */
function tailscale(args, opts = {}) {
  const inApp = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
  const bin = spawnSync("tailscale", ["version"]).error
    ? existsSync(inApp)
      ? inApp
      : fail("Tailscale isn't installed here")
    : "tailscale";
  return execFileSync(bin, args, { encoding: "utf8", ...opts });
}

function settings() {
  try {
    // The environment wins over the file, as it does for the servers.
    return { ...readConfig(), ...process.env };
  } catch (err) {
    fail(err.message);
  }
}

for (const tool of ["git", "tmux"]) {
  if (spawnSync(tool, ["-V"]).error) fail(`${tool} isn't installed here`);
}
const file = configPath();
const env = settings();
const isNew = !existsSync(file);
if (!isNew && env.TV_ROLE !== "device") {
  fail(
    `This machine is set up as a hub. To lend it to another one instead, put role = "device" in ${file} and run this again.`,
  );
}
const name = nameArg || env.TV_DEVICE_NAME || os.hostname().split(".")[0];
const port = env.TV_DEVICE_PORT || "7710";

// Set for a machine the hub reaches some other way (or in a test).
let url = env.TV_DEVICE_URL;
if (!url) {
  try {
    const { Self } = JSON.parse(tailscale(["status", "--json"]));
    url = `https://${Self.DNSName.replace(/\.$/, "")}:${port}`;
  } catch (err) {
    fail(`Can't ask Tailscale for this machine's address: ${err.message}`);
  }
}
// Before anything here changes, and minutes of building.
await ask({ code, name, url });

if (isNew) {
  step(`Settings in ${file}`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    `# Thunder Vision settings for this machine. config.example.toml in the\n` +
      `# repo lists them all.\n\n${stringify({ role: "device", name })}`,
    { mode: 0o600, flag: "wx" },
  );
}

// A new secret each time: whoever had the last one is out.
let secret = env.TV_DEVICE_SECRET?.trim();
if (!secret) {
  secret = randomBytes(32).toString("base64url");
  const data = (env.TV_DATA_DIR || "~/.thunder-vision").replace(
    /^~(?=\/|$)/,
    os.homedir(),
  );
  const at = path.join(data, "device-secret");
  mkdirSync(data, { recursive: true });
  writeFileSync(`${at}.new`, `${secret}\n`, { mode: 0o600 });
  renameSync(`${at}.new`, at);
}

// The release restarts the device, which reads the secret as it starts.
const released = spawnSync(path.join(import.meta.dirname, "release.sh"), {
  stdio: "inherit",
});
if (released.status !== 0) fail("The release failed; see above.");

if (!env.TV_DEVICE_URL) {
  step("Put it on the tailnet");
  try {
    tailscale(
      ["serve", "--bg", `--https=${port}`, `http://127.0.0.1:${port}`],
      { stdio: "inherit" },
    );
    const { AllowFunnel } = JSON.parse(
      tailscale(["serve", "status", "--json"]) || "{}",
    );
    const open = Object.entries(AllowFunnel ?? {}).some(
      ([at, on]) => on && at.endsWith(`:${port}`),
    );
    if (open) {
      fail(
        `Port ${port} is open to the internet. Close it with: tailscale funnel --https=${port} off`,
      );
    }
  } catch (err) {
    fail(`tailscale serve didn't work: ${err.message}`);
  }
}

step(`Tell ${hub}`);
const { id } = await ask({ code, name, url, secret });
console.log(`✓ Paired as ${id}. Its projects show up on the hub in a moment.`);
