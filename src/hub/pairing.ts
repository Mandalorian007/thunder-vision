import { randomInt, timingSafeEqual } from "node:crypto";
import { DEVICE_PROTOCOL, toDeviceId } from "../shared/devices";
import type { DeviceReply } from "../shared/devices";
import { ask, forget, targets } from "./devices";
import { hostAllowed } from "../node/origin";
import { paired, savePaired } from "./paired";

// Adding a machine: the page asks for a code, `pnpm pair <hub> <code>` on the
// new machine sends it back with that machine's address and secret, and the
// hub keeps those once the machine has answered to them.

/** Long enough to install and build on the new machine. */
const CODE_MS = 30 * 60_000;
const MAX_WRONG = 10;
// No 0/O, 1/I/L: it may be typed by hand. 10 of these are about 49 bits.
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

type Code = { code: string; expiresAt: number; wrong: number };
// On globalThis: each API route may be bundled with its own copy of this file.
const held = globalThis as { __tvPairing?: Code | null };

/** A new code; the one before it stops working. */
export function newCode() {
  const code = Array.from(
    { length: 10 },
    () => LETTERS[randomInt(LETTERS.length)],
  ).join("");
  const expiresAt = Date.now() + CODE_MS;
  held.__tvPairing = { code, expiresAt, wrong: 0 };
  return { code, expiresAt };
}

/** Whether it's the code on the page. Ten wrong ones and it's void. */
export function codeMatches(given: unknown) {
  const now = held.__tvPairing;
  if (!now || now.expiresAt < Date.now()) return false;
  const a = Buffer.from(typeof given === "string" ? given.toUpperCase() : "");
  const b = Buffer.from(now.code);
  if (a.length === b.length && timingSafeEqual(a, b)) return true;
  if (++now.wrong >= MAX_WRONG) held.__tvPairing = null;
  return false;
}

/** The address of a device: tailscale serve, or a port on this machine. */
function deviceUrl(raw: unknown) {
  const url = typeof raw === "string" ? URL.parse(raw) : null;
  if (!url || !hostAllowed(url.host)) return null;
  const tailnet = url.hostname.endsWith(".ts.net");
  if (url.protocol !== (tailnet ? "https:" : "http:")) return null;
  return url.origin;
}

/** Adds the machine, or says why not. The code is used up only if it works. */
export async function join(input: Record<string, unknown>) {
  const url = deviceUrl(input.url);
  if (!url) return { error: "The address should be https://….ts.net" };
  if (typeof input.name !== "string" || !input.name.trim()) {
    return { error: "It needs a name" };
  }
  // Paired before: it keeps the name it has here, and gets a new secret.
  const before = paired().find((p) => p.url === url);
  const id = before?.id ?? toDeviceId(input.name);
  if (!before && targets().some((t) => t.id === id)) {
    return { error: `There is already a machine called ${id}` };
  }
  // Asked before the machine sets itself up: it's welcome.
  if (input.secret === undefined) return {};
  const secret = input.secret;
  if (typeof secret !== "string" || !/^[\x21-\x7e]{16,200}$/.test(secret)) {
    return { error: "The secret should be 16 to 200 plain characters" };
  }
  let res: Response;
  try {
    res = await ask({ id, url, secret, local: false }, "/v1/fleet");
  } catch {
    return { error: `The hub can't reach ${url}` };
  }
  if (!res.ok) {
    const why = res.status === 403 ? await res.text() : `error ${res.status}`;
    return { error: `${url} refused the hub: ${why.slice(0, 100)}` };
  }
  const { protocol } = (await res.json()) as DeviceReply;
  if (protocol !== DEVICE_PROTOCOL) {
    return { error: "It runs another version than the hub: update both" };
  }
  savePaired([...paired().filter((p) => p.url !== url), { id, url, secret }]);
  forget(id);
  held.__tvPairing = null;
  return { id };
}
