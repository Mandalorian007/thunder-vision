import {
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  stat,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MAIN_PAGE, REPORTS_DIR, type Reports } from "../lib/reports";
import { DATA_DIR } from "./data";
import { README } from "./report-readme";
import { checkoutRoot, tildify, untilde } from "./repos";

// The device's side of status reports: finding a session's `.thunder-vision/`
// folder and reading files out of it, and only out of it.

const home = os.homedir();
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_PAGES = 100;

/**
 * The project folder a session's reports belong to: the top of the checkout
 * it is in (a worktree has its own), else the folder itself. Never the home
 * folder, whose `.thunder-vision` is this app's own data, secret included.
 */
async function rootFor(cwd: string) {
  if (!path.isAbsolute(cwd)) return null;
  const root = (await checkoutRoot(cwd)) ?? cwd;
  if (root === path.dirname(root) || (await isOurs(root))) return null;
  return root;
}

/** Whether `root` holds Thunder Vision's data rather than a project's pages. */
async function isOurs(root: string) {
  const same = async (a: string, b: string) => {
    try {
      const [x, y] = await Promise.all([
        stat(/*turbopackIgnore: true*/ a),
        stat(/*turbopackIgnore: true*/ b),
      ]);
      return x.ino === y.ino && x.dev === y.dev;
    } catch {
      return false;
    }
  };
  return (
    (await same(root, home)) ||
    (await same(
      path.join(/*turbopackIgnore: true*/ root, REPORTS_DIR),
      DATA_DIR,
    ))
  );
}

/** The real folder under `root`, or null if there's none (or it's a link). */
async function folderIn(root: string) {
  const dir = path.join(/*turbopackIgnore: true*/ root, REPORTS_DIR);
  try {
    if (!(await lstat(dir)).isDirectory()) return null;
    return await realpath(dir);
  } catch {
    return null;
  }
}

/**
 * Keeps the folder out of git and explained, without touching the project's
 * own .gitignore. A file that is already there is never changed, so editing
 * the .gitignore is how to commit one project's pages.
 */
async function furnish(dir: string, has: string[] = []) {
  const files = { ".gitignore": "*\n", "README.md": README };
  for (const [name, text] of Object.entries(files)) {
    if (has.includes(name)) continue;
    await writeFile(path.join(/*turbopackIgnore: true*/ dir, name), text, {
      flag: "wx",
    }).catch(() => {}); // Already there, or a read-only folder.
  }
}

/** What a session's Status tab lists; null where reports can't live. */
export async function reportsFor(cwd: string): Promise<Reports | null> {
  const root = await rootFor(cwd);
  if (!root) return null;
  const none = {
    dir: `${tildify(root)}/${REPORTS_DIR}`,
    ready: false,
    pages: [],
  };
  const dir = await folderIn(root);
  if (!dir) return none;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => null);
  if (!entries) return none;
  await furnish(
    dir,
    entries.map((e) => e.name),
  );
  const now = Date.now();
  const pages = await Promise.all(
    entries
      .filter((e) => e.isFile() && /^[^.].*\.html?$/i.test(e.name))
      .map(async ({ name }) => {
        const info = await stat(
          path.join(/*turbopackIgnore: true*/ dir, name),
        ).catch(() => null);
        if (!info) return []; // Gone since.
        const modifiedAt = Math.round(info.mtimeMs);
        const ageSeconds = Math.max(0, Math.round((now - modifiedAt) / 1000));
        return [{ name, modifiedAt, ageSeconds }];
      }),
  );
  return {
    ...none,
    ready: true,
    pages: pages
      .flat()
      .sort(
        (a, b) =>
          Number(b.name === MAIN_PAGE) - Number(a.name === MAIN_PAGE) ||
          b.modifiedAt - a.modifiedAt,
      )
      .slice(0, MAX_PAGES),
  };
}

/** Makes the folder, with its README, for a session in `cwd`. */
export async function setUpReports(cwd: string) {
  const root = await rootFor(cwd);
  if (!root) return false;
  await mkdir(path.join(/*turbopackIgnore: true*/ root, REPORTS_DIR), {
    recursive: true,
  });
  const dir = await folderIn(root);
  if (!dir) return false;
  await furnish(dir);
  return true;
}

/**
 * One file for the reports port, by its path ("~/repos/x/.thunder-vision/a.html").
 * Pages can run scripts from anywhere, so this refuses everything but plain,
 * undotted files that really are inside a project's reports folder.
 */
export async function readReport(
  file: string,
  { known, head }: { known?: string | null; head?: boolean } = {},
): Promise<Response> {
  const missing = () => new Response(null, { status: 404 });
  const parts = path.normalize(untilde(file)).split("/");
  const at = parts.indexOf(REPORTS_DIR);
  const inside = parts.slice(at + 1);
  if (parts[0] !== "" || at < 2 || !inside.length || file.includes("\0")) {
    return missing();
  }
  if (inside.some((p) => !p || p.startsWith("."))) return missing();
  const root = parts.slice(0, at).join("/");
  if (await isOurs(root)) return missing();
  const dir = await folderIn(root);
  if (!dir) return missing();
  try {
    const real = await realpath(/*turbopackIgnore: true*/ parts.join("/"));
    if (!real.startsWith(`${dir}/`)) return missing();
    const info = await stat(real);
    if (!info.isFile()) return missing();
    if (info.size > MAX_BYTES) return new Response(null, { status: 413 });
    const etag = `"${Math.round(info.mtimeMs).toString(36)}-${info.size.toString(36)}"`;
    const headers = { ETag: etag };
    if (known === etag) return new Response(null, { status: 304, headers });
    if (head) return new Response(null, { headers });
    return new Response(new Uint8Array(await readFile(real)), { headers });
  } catch {
    return missing();
  }
}
