import "./src/server/env";
import { createServer, type IncomingMessage } from "node:http";
import os from "node:os";
import { sendBody } from "./src/server/stream";
import { WebSocketServer } from "ws";
import { toDeviceId } from "./src/lib/devices";
import { handleDevice } from "./src/server/device-api";
import { hostAllowed } from "./src/server/origin";
import { attachPty } from "./src/server/pty-bridge";
import { secretMatches } from "./src/server/secret";
import { watchStats } from "./src/server/stats";
import { MAX_UPLOAD_BYTES } from "./src/server/uploads";

// One of these runs on every machine whose tmux sessions Thunder Vision
// shows, the hub's own included. It has no pages: the hub is its only caller.

// Loopback only, on purpose: tailscale serve is the way in from another
// machine. Not configurable, so a stray HOST=0.0.0.0 can't expose a shell.
const hostname = "127.0.0.1";
const port = Number(process.env.TV_DEVICE_PORT || 7710);
const name = toDeviceId(
  process.env.TV_DEVICE_NAME || os.hostname().split(".")[0],
);
/** Optional comma-separated Tailscale logins allowed in, e.g. "you@github". */
const allowedLogins = (process.env.TV_ALLOWED_LOGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * This is a remote shell, and nothing here is for a browser. The hub proves
 * itself with the shared secret in a header, which a web page cannot send on
 * a WebSocket; a request that names an Origin came from a page, so it is
 * refused outright. That replaces the hub's same-origin check, which only
 * means something for browsers.
 */
function rejectReason(req: IncomingMessage): string | null {
  const forwarded = req.headers["x-forwarded-host"];
  if (!hostAllowed(req.headers.host) || (forwarded && !hostAllowed(forwarded)))
    return "unknown host";
  if (req.headers.origin || req.headers["sec-fetch-site"])
    return "browsers are not allowed";
  // tailscale serve stamps this on requests that arrive from the public internet.
  if (req.headers["tailscale-funnel-request"])
    return "funnel requests are not allowed";
  // The hub on this machine comes straight to the loopback port, with no
  // Tailscale identity; anything tailscale serve proxied must be one of you.
  const proxied = forwarded || req.headers["x-forwarded-for"];
  if (proxied && allowedLogins.length) {
    const login = req.headers["tailscale-user-login"];
    if (typeof login !== "string" || !allowedLogins.includes(login))
      return "tailscale login not allowed";
  }
  if (!secretMatches(req.headers.authorization)) return "wrong device secret";
  return null;
}

/** The whole body, or null once it runs past what an upload may be. */
async function read(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_UPLOAD_BYTES + 1024) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  const reason = rejectReason(req);
  if (reason) {
    res.writeHead(403).end(reason);
    return;
  }
  // A reader who leaves ends the work too; a map's live feed never would.
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  try {
    const method = req.method ?? "GET";
    const bytes = method === "GET" ? undefined : await read(req);
    if (bytes === null) {
      res.writeHead(413).end("too large");
      return;
    }
    const answer = await handleDevice(
      new Request(`http://${hostname}:${port}${req.url ?? "/"}`, {
        method,
        headers: req.headers as Record<string, string>,
        body: bytes?.length ? new Uint8Array(bytes) : undefined,
        signal: gone.signal,
      }),
    );
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    await sendBody(answer, res);
  } catch (err) {
    console.error("[thunder-vision] device request failed", err);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  // Unheard, a reset while we refuse would end the process, terminals and all.
  socket.on("error", () => socket.destroy());
  // Null for a path like "//", which new URL() would throw on.
  const url = URL.parse(req.url ?? "/", "http://localhost");
  const reason =
    rejectReason(req) ?? (url?.pathname === "/v1/pty" ? null : "no such call");
  if (reason || !url) {
    console.warn(`[thunder-vision] device rejected ws: ${reason}`);
    socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    attachPty(ws, url.searchParams).catch((err) => {
      console.error("[thunder-vision] attach failed", err);
      ws.close(1011, "attach failed");
    });
  });
});

server.listen(port, hostname, () => {
  watchStats(port);
  console.log(
    `⚡ Thunder Vision device "${name}" on http://${hostname}:${port}`,
  );
});
