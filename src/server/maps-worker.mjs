// Runs Holoscape in a thread of the device (started by maps.ts), so reading a
// large repo, or a crash in it, never holds up a terminal. Plain JS, loaded
// from here as it is: Holoscape is ESM and the bundled device is not.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { addRepo, defaultHome, serve } from "holoscape/node";

// The library `npx holoscape` uses too, so a map named there shows up here.
const home = defaultHome();
const { server, url } = await serve({ home });

/** @param {string} name */
function sourceOf(name) {
  try {
    return readFileSync(path.join(home, name, "repo.txt"), "utf8").trim();
  } catch {
    return null;
  }
}

/** The repo's name in the library; two folders may share theirs. @param {string} repo */
function nameOf(repo) {
  const plain =
    path
      .basename(repo)
      .replace(/[^\w.-]+/g, "-")
      .replace(/^\.+/, "") || "repo";
  if ([null, repo].includes(sourceOf(plain))) return plain;
  const mark = createHash("sha256").update(repo).digest("hex").slice(0, 6);
  return `${plain}-${mark}`;
}

/** @type {Map<string, Promise<unknown>>} */
const adding = new Map();

/** @param {string} repo */
async function add(repo) {
  const name = nameOf(repo);
  // One that is there is kept up to date while it's looked at, in the way it
  // was added: by folders, or named by Claude if you asked for that yourself.
  if (existsSync(path.join(home, name, "about.json"))) return name;
  let run = adding.get(repo);
  if (!run) {
    run = addRepo(repo, { home, name, ai: false }).finally(() =>
      adding.delete(repo),
    );
    adding.set(repo, run);
  }
  await run;
  return name;
}

// Holoscape's server has no password. Only the device may use this one.
const [answer] = server.listeners("request");
server.removeAllListeners("request");
server.on("request", async (req, res) => {
  if (req.headers.authorization !== workerData.key) {
    res.writeHead(403).end();
    return;
  }
  if (req.method !== "POST") {
    answer.call(server, req, res);
    return;
  }
  /** @param {number} status @param {object} data */
  const reply = (status, data) =>
    res
      .writeHead(status, { "Content-Type": "application/json" })
      .end(JSON.stringify(data));
  try {
    let text = "";
    for await (const chunk of req) text += chunk;
    reply(200, { map: await add(JSON.parse(text).repo) });
  } catch (err) {
    reply(400, { error: err instanceof Error ? err.message : String(err) });
  }
});

parentPort?.postMessage(url);
