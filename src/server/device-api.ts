import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { basename } from "node:path";
import { promisify } from "node:util";
import { DEVICE_PROTOCOL } from "../lib/devices";
import { toProjectName, toSessionName, uniqueName } from "../lib/names";
import { body, error, NO_SUCH_CALL, noStore } from "./http";
import { openMap, readMap } from "./maps";
import type { ProjectInfo } from "../lib/projects";
import {
  findProject,
  listProjects,
  makeProject,
  recentCommits,
} from "./projects";
import { readReport, setUpReports } from "./reports";
import { getStats } from "./stats";
import {
  exitCopyMode,
  hasSession,
  killSession,
  listSessions,
  newSession,
  renameSession,
  setSessionOrder,
  type TmuxSession,
} from "./tmux";
import { sourceFolder, startUpdate } from "./update";
import { MAX_UPLOAD_BYTES, saveUpload } from "./uploads";

// What a device answers to: its tmux sessions, its projects and its uploads.
// Only the hub calls these (device.ts checks who is asking), and the hub has
// already checked that the request came from its own page.

/** GET /v1/fleet. */
export type DeviceReply = {
  protocol: number;
  laptop: boolean;
  /** Absent from releases before pairing. */
  release?: string | null;
  canUpdate?: boolean;
  projects: ProjectInfo[];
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

const running = async () => (await listSessions()).map((s) => s.dir);

/** The listed project a call is about, by its folder. */
const projectOf = async (dir: unknown) => findProject(dir, await running());
const noProject = () => error(404, "No such project");

/** Everything there is to show, for the hub's poll. */
async function fleet() {
  const [sessions, isPortable] = await Promise.all([
    listSessions(),
    isLaptop(),
  ]);
  return json({
    protocol: DEVICE_PROTOCOL,
    laptop: isPortable,
    release: process.env.TV_RELEASE || null,
    canUpdate: !!(await sourceFolder()),
    projects: await listProjects(sessions.map((s) => s.dir)),
    sessions,
  } satisfies DeviceReply);
}

/** { name } → { dir }, a new project in this device's root. */
async function createProject(req: Request) {
  const name = toProjectName(str((await body(req)).name));
  if (!name) return error(400, "That can't be a folder's name");
  const dir = await makeProject(name);
  return dir
    ? json({ dir }, 201)
    : error(409, `There is already a folder called ${name}`);
}

/** Pull and release the latest. The hub's own machine is deployed instead. */
async function update() {
  const problem = await startUpdate();
  return problem ? error(409, problem) : json({}, 202);
}

/** What the Terminal button starts. "" leaves it at a shell. */
const agent = () => process.env.TV_AGENT ?? "claude";

/**
 * { dir, prompt?, shell? } → a new detached session in that project, with an
 * agent in it unless `shell`. `prompt` is the agent's first message. The
 * session is named after the folder, "-2", "-3"… when that's taken.
 */
async function create(req: Request) {
  const input = await body(req);
  const dir = await projectOf(input.dir);
  if (!dir) return noProject();
  const name = uniqueName(
    toSessionName(basename(dir)) || "root",
    (await listSessions()).map((s) => s.name),
  );
  const prompt = str(input.prompt).replace(/[\x00-\x1f\x7f]+/g, " ");
  const quoted = prompt && ` '${prompt.replaceAll("'", `'\\''`)}'`;
  const command = input.shell === true || !agent() ? "" : agent() + quoted;
  try {
    await newSession(name, dir, command || undefined);
  } catch (err) {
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

/** { dir } → a `.thunder-vision/` folder for that project. */
async function reportsSetup(req: Request) {
  const dir = await projectOf((await body(req)).dir);
  if (!dir) return noProject();
  if (!(await setUpReports(dir))) {
    return error(400, "Status pages need a project folder");
  }
  return json({});
}

/** { dir } → { map }, the map of that project's repo, made if need be. */
async function mapSetup(req: Request) {
  const dir = await projectOf((await body(req)).dir);
  return dir ? openMap(dir) : noProject();
}

/** ?dir= → that project's latest commits. */
async function commits(req: Request) {
  const dir = await projectOf(new URL(req.url).searchParams.get("dir"));
  return dir ? json(await recentCommits(dir)) : noProject();
}

const MAPS = "/v1/maps";

const routes: Record<string, (req: Request) => Promise<Response>> = {
  "GET /v1/fleet": fleet,
  // What a hub from before projects asks for: enough to say who is behind.
  "GET /v1/sessions": async () =>
    json({ protocol: DEVICE_PROTOCOL, laptop: await isLaptop() }),
  "POST /v1/projects": createProject,
  "POST /v1/update": update,
  "POST /v1/sessions": create,
  "PATCH /v1/sessions": rename,
  "DELETE /v1/sessions": kill,
  "PUT /v1/sessions/order": order,
  "POST /v1/sessions/live": live,
  "GET /v1/commits": commits,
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
  if (!route) return error(404, NO_SUCH_CALL);
  try {
    return await route(req);
  } catch (err) {
    if (req.signal.aborted) return error(499, "The caller left");
    console.error("[thunder-vision] device call failed", err);
    return error(500, err instanceof Error ? err.message : "Device error");
  }
}
