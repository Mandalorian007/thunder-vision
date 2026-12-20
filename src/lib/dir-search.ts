import type { Dir } from "@/server/repos";

/** At most this many folders come back from a search. */
const LIMIT = 50;
/** A subfolder ranks this far below a repo that matches as well. */
const SUBDIR_PENALTY = 40;

/**
 * How well `q` matches one folder name: exact, then prefix, then the start of
 * a word in it ("vision" in "thunder-vision"), then anywhere in it. `fuzzy`
 * also takes initials ("tv" for "thunder-vision") and, last, letters spread
 * through the name from its first. 0 is no match. Ties go to the folder
 * touched most recently.
 */
function score(name: string, q: string, fuzzy: boolean) {
  const n = name.toLowerCase();
  if (q === "") return 1;
  if (n === q) return 100;
  if (n.startsWith(q)) return 70;
  const at = n.indexOf(q);
  if (at > 0 && /[-_.]/.test(n[at - 1])) return 55;
  if (at > 0) return 35;
  if (!fuzzy || n[0] !== q[0]) return 0;
  const initials = n
    .split(/[-_.]+/)
    .map((w) => w[0])
    .join("");
  if (inOrder(initials, q)) return 25;
  return inOrder(n, q) ? 10 : 0;
}

/** Whether `q`'s letters all appear in `s`, in order. */
function inOrder(s: string, q: string) {
  let i = 0;
  for (const ch of s) if (ch === q[i]) i++;
  return i === q.length;
}

/**
 * The folders that match a search, best first. A search is about one folder's
 * own name, not the path above it, so a repo's subfolders don't all match its
 * name. They show up when their own name matches (below the repos), or by
 * path: "repo/" lists a repo's subfolders and "repo/sub" (or "repo sub")
 * narrows them.
 */
export function searchDirs(dirs: Dir[], rootName: string, query: string) {
  const raw = query.trim().toLowerCase();
  const parts = raw.split(/[\s/]+/);
  // "repo/" means: inside repo.
  if (/[\s/]$/.test(raw)) parts[parts.length - 1] = "";
  const words = parts.filter((w, i) => w !== "" || i === parts.length - 1);
  if (words.length === 0 || words.length > 2) return [];
  const [first, second] = words;

  const ranked: { dir: Dir; score: number }[] = [];
  for (const dir of dirs) {
    const segs = dir.rel === "" ? [rootName] : dir.rel.split("/");
    let s = 0;
    if (words.length === 1) {
      s = score(segs[segs.length - 1], first, segs.length === 1);
      if (segs.length === 2) s = Math.max(0, s - SUBDIR_PENALTY);
    } else if (segs.length === 2) {
      const parent = score(segs[0], first, true);
      const child = score(segs[1], second, true);
      if (parent && child) s = parent + child;
    } else if (second === "" && segs.length === 1) {
      // The repo itself, above its subfolders.
      const repo = score(segs[0], first, true);
      if (repo) s = 1000 + repo;
    }
    if (s > 0) ranked.push({ dir, score: s });
  }
  return ranked
    .sort((a, b) => b.score - a.score || b.dir.modifiedAt - a.dir.modifiedAt)
    .slice(0, LIMIT)
    .map((r) => r.dir);
}
