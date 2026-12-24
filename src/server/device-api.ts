import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { promisify } from "node:util";
import { DEVICE_PROTOCOL } from "../lib/devices";
import { toSessionName, uniqueName } from "../lib/names";
import { body, error, noStore } from "./http";
import { openMap, readMap } from "./maps";
import {
  listDirs,
  prepareDir,
  sessionNameFor,
  SetupError,
  toAbsolute,
} from "./repos";
import { readReport, setUpReports } from "./reports";
import { getStats } from "./stats";
import {
  exitCopyMode,
  hasSession,
  killSession,
  listSessions,
  newSession,
  renameSession,
  sessionPath,
  setSessionOrder,
  type TmuxSession,
} from "./tmux";
import { MAX_UPLOAD_BYTES, saveUpload } from "./uploads";

// What a device answers to: its tmux sessions, its folders and its uploads.
// Only the hub calls these (device.ts checks who is asking), and the hub has
// already checked that the request came from its own page.

/** GET /v1/sessions. */
export type DeviceSessions = {
  protocol: number;
  laptop: boolean;
  sessions: TmuxSession[];
};

const run = promisify(execFile);

/** A battery means a laptop. Asked once; it doesn't change. */
let laptop: Promise<boolean> | null = null;
function isLaptop() {
  return (laptop ??= (async () => {
    try {
      if (process.platform === "darwin") {
        const { stdout } = await run("/usr/bin/pmset", ["-g", "batt"]);
        return /InternalBattery/.test(stdout);
      }
      return (await readdir("/sys/class/power_supply")).some((n) =>
        n.startsWith("BAT"),
      );
    } catch {
      return false;
    }
  })());
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: noStore });
const clash = (name: string) =>
  error(409, `Session ${name} already exists`, { name });

/**
 * { dir, create?, git?, clone?, name?, command? } → new detached session.
 * `dir` is relative to TV_ROOT, or "~/…" / "/…". `clone` is a git URL to
 * clone into `dir` first; `command` is typed into the new shell. With no
 * `name`, a taken one gets "-2", "-3"…, so a folder can hold several sessions.
 */
async function create(req: Request) {
  const input = await body(req);
  if (typeof input.dir !== "string") return error(400, "dir is required");

  const abs = toAbsolute(input.dir);
  const taken = (await listSessions()).map((s) => s.name);
  const name =
    toSessionName(str(input.name)) || uniqueName(sessionNameFor(abs), taken);
  // Before touching the disk, so a clash doesn't leave a fresh folder behind.
  if (taken.includes(name)) return clash(name);

  try {
    await prepareDir(abs, {
      create: input.create === true,
      git: input.git === true,
      clone: str(input.clone) || undefined,
    });
    await newSession(name, abs, str(input.command) || undefined);
  } catch (err) {
    if (err instanceof SetupError) return error(400, err.message);
    const stderr = (err as { stderr?: string }).stderr ?? "";
    if (/duplicate session/.test(stderr)) return clash(name);
    throw err;
  }
  return json({ name }, 201);
}

/** { name, to } → rename-session. */
async function rename(req: Request) {
  const input = await body(req);
  const from = str(input.name);
  const to = toSessionName(str(input.to));
  if (!to) return error(400, "New name is required");
  if (!(await hasSession(from))) return error(404, "No such session");
  if (to !== from) {
    if (await hasSession(to)) return clash(to);
    await renameSession(from, to);
  }
  return json({ name: to });
}

/** { name } → kill-session. */
async function kill(req: Request) {
  const { name } = await body(req);
  if (typeof name !== "string" || !(await hasSession(name))) {
    return error(404, "No such session");
  }
  await killSession(name);
  return json({});
}

/** { places: { name: n } } → each session's place in the sidebar. */
async function order(req: Request) {
  const { places } = await body(req);
  if (!places || typeof places !== "object") {
    return error(400, "places is required");
  }
  const known = new Set((await listSessions()).map((s) => s.name));
  const valid = Object.entries(places).filter(
    (e): e is [string, number] =>
      known.has(e[0]) && Number.isInteger(e[1]) && (e[1] as number) >= 0,
  );
  await setSessionOrder(Object.fromEntries(valid));
  return json({});
}

/** { name } → out of copy mode, back to live output. */
async function live(req: Request) {
  const { name } = await body(req);
  if (typeof name !== "string" || !(await hasSession(name))) {
    return error(404, "No such session");
  }
  await exitCopyMode(name);
  return json({});
}

/**
 * The file itself as the body, its name in X-File-Name (URI-encoded) →
 * { path } on this device, for typing into a session.
 */
async function upload(req: Request) {
  let name = "upload";
  try {
    name = decodeURIComponent(req.headers.get("x-file-name") ?? "") || name;
  } catch {
    // Keep the fallback.
  }
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) {
    return error(413, `Over the ${MAX_UPLOAD_BYTES / 1024 / 1024} MB limit`);
  }
  if (bytes.length === 0) return error(400, "Empty file");
  return json({ path: saveUpload(name, bytes) });
}

/** ?path= → one file of a project's status pages, as is. */
const report = (head: boolean) => (req: Request) =>
  readReport(new URL(req.url).searchParams.get("path") ?? "", {
    known: req.headers.get("if-none-match"),
    head,
  });

/** { name } → a `.thunder-vision/` folder for that session's project. */
async function reportsSetup(req: Request) {
  const { name } = await body(req);
  const cwd = typeof name === "string" ? await sessionPath(name) : null;
  if (cwd === null) return error(404, "No such session");
  if (!(await setUpReports(cwd))) {
    return error(400, "Status pages need a project folder");
  }
  return json({});
}

/** { name } → { map }, the map of that session's repo, made if need be. */
async function mapSetup(req: Request) {
  const { name } = await body(req);
  const cwd = typeof name === "string" ? await sessionPath(name) : null;
  if (cwd === null) return error(404, "No such session");
  return openMap(cwd);
}

const MAPS = "/v1/maps";

const routes: Record<string, (req: Request) => Promise<Response>> = {
  "GET /v1/sessions": async () =>
    json({
      protocol: DEVICE_PROTOCOL,
      laptop: await isLaptop(),
      sessions: await listSessions(),
    } satisfies DeviceSessions),
  "POST /v1/sessions": create,
  "PATCH /v1/sessions": rename,
  "DELETE /v1/sessions": kill,
  "PUT /v1/sessions/order": order,
  "POST /v1/sessions/live": live,
  "GET /v1/dirs": async () => json(await listDirs()),
  "GET /v1/stats": async () => json(getStats()),
  "POST /v1/uploads": upload,
  "GET /v1/reports": report(false),
  "HEAD /v1/reports": report(true),
  "POST /v1/reports": reportsSetup,
  [`POST ${MAPS}`]: mapSetup,
};

export async function handleDevice(req: Request): Promise<Response> {
  const { pathname, search } = new URL(req.url);
  const reading = req.method === "GET" || req.method === "HEAD";
  const route =
    reading && pathname.startsWith(`${MAPS}/`)
      ? () => readMap(pathname.slice(MAPS.length) + search, req)
      : routes[`${req.method} ${pathname}`];
  if (!route) return error(404, "No such call");
  try {
    return await route(req);
  } catch (err) {
    if (req.signal.aborted) return error(499, "The caller left");
    console.error("[thunder-vision] device call failed", err);
    return error(500, err instanceof Error ? err.message : "Device error");
  }
}
