import { randomBytes } from "node:crypto";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { error } from "./http";
import { mainCheckout } from "./repos";

// The device's side of the Map tab: Holoscape's own pages and data, from a
// server in a thread of its own (maps-worker.mjs) that starts on first use.

const key = randomBytes(24).toString("base64url");
let running: Promise<string> | null = null;

/** Where the thread listens. After a crash, the next call starts another. */
function server() {
  return (running ??= new Promise<string>((ready, fail) => {
    const worker = new Worker(
      // Not bundled; a release holds the sources beside dist/.
      path.resolve(/*turbopackIgnore: true*/ "src/server/maps-worker.mjs"),
      { workerData: { key }, execArgv: [] },
    );
    worker.once("message", ready);
    worker.on("error", (err) => {
      console.error("[thunder-vision] maps stopped", err);
      fail(err);
    });
    worker.on("exit", () => {
      running = null;
      fail(new Error("Maps stopped"));
    });
  }));
}

// Joined as text: as a relative URL, "//elsewhere/x" would leave this machine.
const call = async (to: string, init: RequestInit = {}) =>
  fetch(new URL(await server()).origin + to, {
    ...init,
    headers: { Authorization: key },
  });

/** Has a map of the repo `cwd` is in, making it the first time: { map }. */
export async function openMap(cwd: string): Promise<Response> {
  // Worktrees share their repo's map, which shows the work in all of them.
  const repo = await mainCheckout(cwd);
  if (!repo) return error(400, "Maps need a git repo");
  return call("/", { method: "POST", body: JSON.stringify({ repo }) });
}

/** One of Holoscape's files, or its stream of live work. `rest` starts with "/". */
export async function readMap(rest: string, req: Request): Promise<Response> {
  const res = await call(rest, { method: req.method, signal: req.signal });
  // fetch has unzipped it, so only what is still true of the body goes along.
  return new Response(res.body, {
    status: res.status,
    headers: {
      "Content-Type":
        res.headers.get("content-type") ?? "application/octet-stream",
    },
  });
}
