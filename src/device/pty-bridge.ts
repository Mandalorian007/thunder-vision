import { closeSync, fstatSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import { spawn } from "node-pty";
import { WebSocket } from "ws";
import { CLOSE, type ClientMessage } from "../shared/protocol";
import { cleanEnv, hasSession, TMUX_BIN } from "./tmux";

const HIGH_WATER = 1 << 20; // pause tmux output when 1MB is queued to a slow client
const PING_MS = 25_000;

function dim(value: string | null, fallback: number) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 2 && n <= 1000 ? n : fallback;
}

// node-pty 1.1.0 leaks one /dev/ptmx descriptor per spawn on macOS: its
// pty_posix_spawn closes low_fds[count..1] and never low_fds[0] (fixed in
// 1.2.0-beta). After ~500 attaches the system pty limit (kern.tty.ptmx_max)
// is exhausted and no app can open a terminal ("forkpty: Device not
// configured"). We close any pty master the spawn opened besides its own.
// Remove once node-pty >= 1.2.0 is installed.
const PTMX_MAJOR =
  process.platform === "darwin" ? statSync("/dev/ptmx").rdev >> 24 : -1;

function openPtyMasters(): Set<number> {
  const fds = new Set<number>();
  if (PTMX_MAJOR < 0) return fds;
  for (const entry of readdirSync("/dev/fd")) {
    const fd = Number(entry);
    try {
      const st = fstatSync(fd);
      if (st.isCharacterDevice() && st.rdev >> 24 === PTMX_MAJOR) fds.add(fd);
    } catch {
      // the fd used to list /dev/fd is already closed
    }
  }
  return fds;
}

function spawnTmuxClient(...args: Parameters<typeof spawn>) {
  const before = openPtyMasters();
  const pty = spawn(...args);
  const own = (pty as unknown as { _fd?: number })._fd;
  for (const fd of openPtyMasters()) {
    if (!before.has(fd) && fd !== own) closeSync(fd);
  }
  return pty;
}

/**
 * Bridge one WebSocket to a fresh `tmux attach` client. Killing the pty only
 * detaches that client; the session itself is untouched.
 */
export async function attachPty(ws: WebSocket, params: URLSearchParams) {
  const name = params.get("session") ?? "";
  if (!(await hasSession(name))) {
    ws.close(CLOSE.NO_SESSION, "no such session");
    return;
  }
  // The client may have gone while we checked; don't spawn a pty nobody will close.
  if (ws.readyState !== WebSocket.OPEN) return;

  const env = { ...cleanEnv(), TERM: "xterm-256color", COLORTERM: "truecolor" };
  // "=" forces an exact session-name match instead of tmux's prefix matching.
  const pty = spawnTmuxClient(
    TMUX_BIN,
    ["-u", "attach-session", "-t", `=${name}`],
    {
      name: "xterm-256color",
      cols: dim(params.get("cols"), 80),
      rows: dim(params.get("rows"), 24),
      cwd: os.homedir(),
      env,
    },
  );

  let paused = false;
  const drain = () => {
    if (ws.bufferedAmount < HIGH_WATER / 4) {
      paused = false;
      pty.resume();
    } else {
      setTimeout(drain, 20);
    }
  };

  pty.onData((data) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(data);
    if (!paused && ws.bufferedAmount > HIGH_WATER) {
      paused = true;
      pty.pause();
      setTimeout(drain, 20);
    }
  });

  pty.onExit(() => {
    if (ws.readyState === WebSocket.OPEN) ws.close(CLOSE.DETACHED, "detached");
  });

  ws.on("message", (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (msg.t === "i" && typeof msg.d === "string") {
      pty.write(msg.d);
    } else if (msg.t === "r") {
      pty.resize(
        dim(String(msg.cols), pty.cols),
        dim(String(msg.rows), pty.rows),
      );
    }
  });

  // Phones drop connections silently; ping so dead sockets get reaped.
  let alive = true;
  ws.on("pong", () => (alive = true));
  const ping = setInterval(() => {
    if (!alive) return ws.terminate();
    alive = false;
    ws.ping();
  }, PING_MS);

  ws.on("close", () => {
    clearInterval(ping);
    pty.kill();
  });
}
