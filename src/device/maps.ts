import { randomBytes } from "node:crypto";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { error } from "../node/http";
import { checkout } from "./repos";

// The device's side of the Map view: Holoscape's own pages and data, from a
// server in a thread of its own (maps-worker.mjs) that starts on first use.

const key = randomBytes(24).toString("base64url");
let running: Promise<string> | null = null;

/** Where the thread listens. After a crash, the next call starts another. */
function server() {
  return (running ??= new Promise<string>((ready, fail) => {
    const worker = new Worker(
      // Not bundled; a release holds the sources beside dist/.
      path.resolve(/*turbopackIgnore: true*/ "src/device/maps-worker.mjs"),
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

/** Has a map of a project's repo, making it the first time: { map }. */
export async function openMap(repo: string): Promise<Response> {
  if (!(await checkout(repo))) return error(400, "Maps need a git repo");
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
