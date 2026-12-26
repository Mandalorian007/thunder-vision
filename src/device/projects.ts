import { execFile } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { Commit, ProjectInfo, Worker } from "../shared/projects";
import { reportsFor } from "./reports";
import {
  checkout,
  mainCheckout,
  ROOT,
  subdirs,
  tildify,
  untilde,
  worktreesOf,
} from "./repos";

// What this device has to work on. A project is a repo (its worktrees belong
// to it) or a plain folder under ROOT, plus wherever else a session runs.
// Nothing is registered: a folder that turns up is a project.

const run = promisify(execFile);
const home = os.homedir();

const mtime = (file: string) =>
  stat(/*turbopackIgnore: true*/ file).then(
    (info) => info.mtimeMs,
    () => 0,
  );

/** The project a folder is in: its repo, or its top folder under ROOT. */
async function projectAt(dir: string) {
  const repo = await mainCheckout(dir);
  if (repo) return repo;
  const rel = path.relative(ROOT, dir);
  return rel && !rel.startsWith("..") && !path.isAbsolute(rel)
    ? path.join(/*turbopackIgnore: true*/ ROOT, rel.split(path.sep)[0])
    : dir;
}

/**
 * The project a session belongs to: the one it was started in, even after a
 * `cd`. A session started in no project in particular (the home folder, or a
 * folder that has since moved) belongs to where it is now.
 */
export async function projectOf(start: string, current: string) {
  const loose = start === home || start === ROOT || !(await mtime(start));
  return projectAt(loose ? current || start : start);
}

/** Every project under ROOT. A folder of repos stands for the repos in it. */
async function projectDirs() {
  const found = await Promise.all(
    (await subdirs(ROOT)).map(async (dir) => {
      const top = await checkout(dir);
      if (top) return [top.main];
      const inside = await Promise.all((await subdirs(dir)).map(checkout));
      const repos = inside.flatMap((c) => (c ? [c.main] : []));
      return repos.length ? repos : [dir];
    }),
  );
  return found.flat();
}

/* -------------------------------- Crew -------------------------------- */

/** Changed this recently, a worktree has someone working in it. */
const WORKING_MS = 10 * 60_000;
const CREW_TTL_MS = 20_000;
const crews = new Map<string, { at: number; crew: Worker[] }>();
const looking = new Set<string>();

type Worktree = Awaited<ReturnType<typeof worktreesOf>>[number];

/** When a worktree last had a commit, or a change to a file git would show. */
async function lastChange({ dir, git }: Worktree) {
  const committed = await mtime(path.join(git, "logs", "HEAD"));
  if (Date.now() - committed < WORKING_MS) return committed;
  try {
    const { stdout } = await run(
      "git",
      ["ls-files", "-z", "--modified", "--others", "--exclude-standard"],
      { cwd: dir, timeout: 10_000, maxBuffer: 16 * 1024 * 1024 },
    );
    const files = stdout.split("\0").filter(Boolean).slice(0, 2000);
    const times = await Promise.all(
      files.map((f) => mtime(path.join(/*turbopackIgnore: true*/ dir, f))),
    );
    return times.reduce((a, b) => Math.max(a, b), committed);
  } catch {
    return committed;
  }
}

/**
 * The worktrees being worked in. Looking through them takes longer than a
 * poll should, so this answers with the last look and starts the next.
 */
function crewOf(dir: string, worktrees: Worktree[]): Worker[] {
  const last = crews.get(dir);
  if (!worktrees.length) return [];
  if (!looking.has(dir) && Date.now() - (last?.at ?? 0) > CREW_TTL_MS) {
    looking.add(dir);
    void (async () => {
      const crew: Worker[] = [];
      // One at a time: this is never worth slowing the work itself down.
      for (const w of worktrees) {
        const at = await lastChange(w);
        if (Date.now() - at < WORKING_MS) crew.push({ branch: w.branch });
      }
      crews.set(dir, { at: Date.now(), crew });
    })().finally(() => looking.delete(dir));
  }
  return last?.crew ?? [];
}

/* ------------------------------- Listing ------------------------------ */

async function describe(dir: string, running: boolean): Promise<ProjectInfo> {
  const [found, worktrees] = await Promise.all([
    checkout(dir),
    worktreesOf(dir),
  ]);
  const [reports, folder, ...commits] = await Promise.all([
    reportsFor(dir, worktrees),
    found ? 0 : mtime(dir),
    // Git adds a line here on every commit, checkout and pull.
    mtime(path.join(/*turbopackIgnore: true*/ dir, ".git", "logs", "HEAD")),
    ...worktrees.map((w) => mtime(path.join(w.git, "logs", "HEAD"))),
  ]);
  const pages = reports?.pages.map((p) => p.modifiedAt) ?? [];
  const touched = Math.max(folder, ...commits, ...pages);
  return {
    dir: tildify(dir),
    name: dir === home ? "~" : path.basename(dir) || "/",
    branch: found?.branch ?? null,
    idleSeconds: Math.max(0, Math.round((Date.now() - touched) / 1000)),
    reports,
    // Nobody works in a project with nothing running, as far as we can tell.
    crew: running ? crewOf(dir, worktrees) : [],
  };
}

/** Folder as shown → where it is, sessions' own folders included. */
async function known(running: string[]) {
  const shown = [...(await projectDirs()).map(tildify), ...running];
  return new Map(shown.map((dir) => [dir, untilde(dir)]));
}

/** `running`: the folders of projects with a session, as sessions name them. */
export async function listProjects(running: string[]) {
  const busy = new Set(running);
  return Promise.all(
    [...(await known(running))].map(([shown, dir]) =>
      describe(dir, busy.has(shown)),
    ),
  );
}

/** Where a listed project is. Null for any other folder, whoever asks. */
export async function findProject(shown: unknown, running: string[]) {
  return typeof shown === "string"
    ? ((await known(running)).get(shown) ?? null)
    : null;
}

/**
 * A new, empty repo in ROOT, as the list shows it. Null if there is already
 * something by that name.
 */
export async function makeProject(name: string) {
  const dir = path.join(/*turbopackIgnore: true*/ ROOT, name);
  await mkdir(/*turbopackIgnore: true*/ ROOT, { recursive: true });
  try {
    await mkdir(/*turbopackIgnore: true*/ dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") return null;
    throw err;
  }
  // Without git it is still a project, only a plain folder.
  await run("git", ["init", "--quiet", "-b", "main"], {
    cwd: dir,
    timeout: 10_000,
  }).catch((err) => console.error("[thunder-vision] git init failed", err));
  return tildify(dir);
}

/** The latest commits, for a project with no status page to show. */
export async function recentCommits(dir: string): Promise<Commit[]> {
  if (!(await checkout(dir))) return [];
  const { stdout } = await run(
    "git",
    ["log", "-6", "--format=%h%x1f%ct%x1f%s"],
    { cwd: dir, timeout: 10_000 },
  ).catch(() => ({ stdout: "" })); // No commits yet.
  return stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [hash, at, subject] = line.split("\x1f");
      const ageSeconds = Math.max(0, Math.round(Date.now() / 1000 - +at));
      return { hash, subject, ageSeconds };
    });
}
