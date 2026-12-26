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
import {
  MAIN_PAGE,
  type ReportPage,
  REPORTS_DIR,
  type Reports,
} from "../shared/reports";
import { DATA_DIR } from "../node/data";
import { README } from "./report-readme";
import { tildify, untilde } from "./repos";

// The device's side of status reports: finding a project's `.thunder-vision/`
// folder and reading files out of it, and only out of it.

const home = os.homedir();
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_PAGES = 100;

/**
 * Whether a folder can hold pages. Never the home folder, whose
 * `.thunder-vision` is this app's own data, secret included.
 */
const canHold = async (root: string) =>
  path.isAbsolute(root) && root !== path.dirname(root) && !(await isOurs(root));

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

/** The pages in one checkout; null when it has no folder for them. */
async function pagesIn(root: string, branch: string | null) {
  if (!(await canHold(root))) return null;
  const dir = await folderIn(root);
  const entries =
    dir && (await readdir(dir, { withFileTypes: true }).catch(() => null));
  if (!dir || !entries) return null;
  await furnish(
    dir,
    entries.map((e) => e.name),
  );
  const now = Date.now();
  const pages = await Promise.all(
    entries
      .filter((e) => e.isFile() && /^[^.].*\.html?$/i.test(e.name))
      .map(async ({ name }): Promise<ReportPage[]> => {
        const info = await stat(
          path.join(/*turbopackIgnore: true*/ dir, name),
        ).catch(() => null);
        if (!info) return []; // Gone since.
        const modifiedAt = Math.round(info.mtimeMs);
        const ageSeconds = Math.max(0, Math.round((now - modifiedAt) / 1000));
        const at = `${tildify(root)}/${REPORTS_DIR}`;
        return [{ dir: at, name, branch, modifiedAt, ageSeconds }];
      }),
  );
  return pages.flat();
}

/**
 * What a project's Status view lists: its own pages, and those agents wrote in
 * its worktrees. Null where there can't be any.
 */
export async function reportsFor(
  root: string,
  worktrees: { dir: string; branch: string }[],
): Promise<Reports | null> {
  if (!(await canHold(root))) return null;
  const [own, ...others] = await Promise.all([
    pagesIn(root, null),
    ...worktrees.map((w) => pagesIn(w.dir, w.branch)),
  ]);
  const main = (p: ReportPage) => Number(p.name === MAIN_PAGE && !p.branch);
  return {
    dir: `${tildify(root)}/${REPORTS_DIR}`,
    pages: [own, ...others]
      .flatMap((pages) => pages ?? [])
      .sort((a, b) => main(b) - main(a) || b.modifiedAt - a.modifiedAt)
      .slice(0, MAX_PAGES),
  };
}

/** Makes a project's folder, with its README. */
export async function setUpReports(root: string) {
  if (!(await canHold(root))) return false;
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
