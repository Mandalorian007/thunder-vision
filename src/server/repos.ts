import { readdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const home = os.homedir();

// turbopackIgnore: these are runtime paths on this machine, not app files to
// bundle; without it the build tries to trace the whole home folder.

/** "~/x" → "/Users/you/x"; config files don't expand it the way a shell does. */
export function tildify(p: string) {
  return p === home || p.startsWith(`${home}/`)
    ? `~${p.slice(home.length)}`
    : p;
}

export const untilde = (p: string) =>
  p === "~" || p.startsWith("~/") ? path.join(home, p.slice(1)) : p;

/** Each folder in here is a project (see projects.ts). */
export const ROOT = path.resolve(
  /*turbopackIgnore: true*/ untilde(
    process.env.TV_ROOT || path.join(home, "repos"),
  ),
);

const branchIn = (head: string) =>
  /^ref: refs\/heads\/(.+)$/.exec(head)?.[1] ?? head.slice(0, 7);

/**
 * The checkout at `dir`, if it is one: its branch (or short commit), and for
 * a linked worktree, whose `.git` is a file, the repo it belongs to.
 */
export async function checkout(dir: string) {
  const git = path.join(dir, ".git");
  try {
    const head = await readFile(path.join(git, "HEAD"), "utf8");
    return { branch: branchIn(head.trim()), main: dir };
  } catch {}
  try {
    const gitdir = /^gitdir: (.+)$/m.exec(await readFile(git, "utf8"))?.[1];
    if (!gitdir) return null;
    const at = path.resolve(dir, gitdir);
    const head = await readFile(path.join(at, "HEAD"), "utf8");
    const main = /^(.+)\/\.git\/worktrees\/[^/]+$/.exec(at)?.[1];
    return { branch: branchIn(head.trim()), main: main ?? dir };
  } catch {
    return null;
  }
}

/** The repo `dir` is in, by its main checkout: where a worktree came from. */
export async function mainCheckout(dir: string) {
  for (let d = dir; d !== home && d !== path.dirname(d); d = path.dirname(d)) {
    const found = await checkout(d);
    if (found) return found.main;
  }
  return null;
}

/** The worktrees made from the repo at `dir` that are still on disk. */
export async function worktreesOf(dir: string) {
  const at = path.join(/*turbopackIgnore: true*/ dir, ".git", "worktrees");
  const names = await readdir(at).catch(() => []);
  const found = await Promise.all(
    names.map(async (name) => {
      const git = path.join(/*turbopackIgnore: true*/ at, name);
      try {
        const [link, head] = await Promise.all([
          readFile(path.join(git, "gitdir"), "utf8"),
          readFile(path.join(git, "HEAD"), "utf8"),
        ]);
        const tree = path.dirname(path.resolve(git, link.trim()));
        await stat(tree);
        return [{ dir: tree, git, branch: branchIn(head.trim()) }];
      } catch {
        return []; // Deleted without `git worktree remove`.
      }
    }),
  );
  return found.flat();
}

export async function subdirs(dir: string) {
  try {
    return (await readdir(dir, { withFileTypes: true }))
      .filter((e) => e.isDirectory() && !/^\.|^node_modules$/.test(e.name))
      .map((e) => path.join(/*turbopackIgnore: true*/ dir, e.name));
  } catch {
    return [];
  }
}
