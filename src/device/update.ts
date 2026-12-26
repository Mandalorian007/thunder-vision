import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { UPDATE_SESSION } from "../shared/devices";
import { cleanEnv, hasSession, newSession } from "./tmux";

const run = promisify(execFile);

/** The checkout this release was made from; null when run from source. */
let source: Promise<string | null> | null = null;
export function sourceFolder() {
  return (source ??= readFile(
    path.join(/*turbopackIgnore: true*/ process.cwd(), ".source"),
    "utf8",
  ).then(
    (s) => s.trim() || null,
    () => null,
  ));
}

/**
 * Pulls and releases, in a tmux session: it outlives this process, which the
 * release restarts, and can be watched. It ends by itself when all went well
 * and stays at a prompt under the error when not. Null, or why it can't.
 */
export async function startUpdate(): Promise<string | null> {
  const dir = await sourceFolder();
  if (!dir) return "It doesn't run a release: update it by hand";
  if (await hasSession(UPDATE_SESSION)) {
    return `Session ${UPDATE_SESSION} is still there: see how it went`;
  }
  try {
    const { stdout } = await run("git", ["status", "--porcelain"], {
      cwd: dir,
      env: cleanEnv(),
    });
    // A release takes the folder as it is, unfinished edits included.
    if (stdout.trim()) return `${dir} has changes that aren't committed`;
  } catch {
    return `Can't read the repo at ${dir}`;
  }
  await newSession(
    UPDATE_SESSION,
    dir,
    // The tmux server may have been started with a NODE_ENV that makes pnpm
    // leave out what the build needs.
    "git pull --ff-only && env -u NODE_ENV pnpm install --frozen-lockfile && env -u NODE_ENV pnpm release && exit",
  );
  return null;
}
