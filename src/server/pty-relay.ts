import { WebSocket } from "ws";
import { CLOSE } from "../lib/protocol";
import { ptyUrl, target } from "./devices";
import { deviceSecret } from "./secret";

const HIGH_WATER = 1 << 20; // stop reading the device when 1MB is queued to a slow browser
const PING_MS = 25_000;

/** Close codes a browser may be sent; the rest (1005, 1006…) are reserved. */
const sendable = (code: number) =>
  code === 1000 || (code >= 3000 && code <= 4999);

/**
 * Joins a browser's terminal socket to the device the session runs on. The
 * device does the tmux work; frames pass through untouched both ways.
 */
export function relayPty(browser: WebSocket, params: URLSearchParams) {
  const device = target(params.get("device"));
  if (!device) {
    browser.close(CLOSE.NO_SESSION, "no such device");
    return;
  }
  const forward = new URLSearchParams(params);
  forward.delete("device");
  const upstream = new WebSocket(ptyUrl(device, forward), {
    headers: { Authorization: `Bearer ${deviceSecret()}` },
    handshakeTimeout: 5000,
  });

  // The page types as soon as it connects; hold that until the device has.
  let waiting: { data: WebSocket.RawData; binary: boolean }[] | null = [];
  upstream.on("open", () => {
    for (const m of waiting ?? []) upstream.send(m.data, { binary: m.binary });
    waiting = null;
  });
  browser.on("message", (data, binary) => {
    if (waiting) waiting.push({ data, binary });
    else if (upstream.readyState === WebSocket.OPEN)
      upstream.send(data, { binary });
  });

  let paused = false;
  const drain = () => {
    if (browser.bufferedAmount < HIGH_WATER / 4) {
      paused = false;
      upstream.resume();
    } else {
      setTimeout(drain, 20);
    }
  };
  upstream.on("message", (data, binary) => {
    if (browser.readyState !== WebSocket.OPEN) return;
    browser.send(data, { binary });
    if (!paused && browser.bufferedAmount > HIGH_WATER) {
      paused = true;
      upstream.pause();
      setTimeout(drain, 20);
    }
  });

  upstream.on("close", (code, reason) => {
    if (browser.readyState !== WebSocket.OPEN) return;
    if (sendable(code)) browser.close(code, reason.toString());
    else browser.close(CLOSE.OFFLINE, "device went away");
  });
  // Unreachable, asleep, or refusing us: the page keeps retrying.
  upstream.on("error", () => {
    if (browser.readyState === WebSocket.OPEN)
      browser.close(CLOSE.OFFLINE, "device offline");
  });

  // Phones drop connections silently; ping so dead sockets get reaped.
  let alive = true;
  browser.on("pong", () => (alive = true));
  const ping = setInterval(() => {
    if (!alive) return browser.terminate();
    alive = false;
    browser.ping();
  }, PING_MS);

  browser.on("close", () => {
    clearInterval(ping);
    // Closing upstream is what detaches the tmux client on the device.
    if (upstream.readyState === WebSocket.CONNECTING) upstream.terminate();
    else upstream.close();
  });
}
