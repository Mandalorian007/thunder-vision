import type { Reports } from "./reports";

// What the app is organised around: a repo or folder on one device. Sessions
// run in it, status pages and the map are about it. Shared by the device, the
// hub and the page.

/** Someone working in one of a project's worktrees. */
export type Worker = { branch: string };

export type Commit = { hash: string; subject: string; ageSeconds: number };

export type ProjectInfo = {
  /** Its folder, as "~/repos/my-app": the main checkout, for a repo. */
  dir: string;
  /** The folder's name. */
  name: string;
  /** Its branch, or a short commit when detached; null outside git. */
  branch: string | null;
  /** Seconds since the last commit, checkout or status page. */
  idleSeconds: number;
  /** Null where there can't be status pages (the home folder). */
  reports: Reports | null;
  /** Worktrees changed in the last few minutes. */
  crew: Worker[];
};

/** Output in the last few seconds usually means Claude is mid-turn. */
export const BUSY_SECONDS = 5;

export const isBusy = (s: { idleSeconds: number }) =>
  s.idleSeconds < BUSY_SECONDS;

/** "now", "40s", "3m", "2h", "5d". */
export function idleLabel(seconds: number) {
  if (seconds < BUSY_SECONDS) return "now";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86_400)}d`;
}

/**
 * How well `q` matches a project's name: exact, then prefix, then the start
 * of a word in it ("vision" in "thunder-vision"), then anywhere, then its
 * initials ("tv") and, last, letters spread through it from its first. 0 is
 * no match.
 */
function score(name: string, q: string) {
  const n = name.toLowerCase();
  if (n === q) return 100;
  if (n.startsWith(q)) return 70;
  const at = n.indexOf(q);
  if (at > 0) return /[-_.\s]/.test(n[at - 1]) ? 55 : 35;
  if (n[0] !== q[0]) return 0;
  const initials = n
    .split(/[-_.\s]+/)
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

/** The projects that match, best first; of equals, the last touched first. */
export function findProjects<T extends ProjectInfo>(all: T[], query: string) {
  const q = query.trim().toLowerCase().replace(/\s+/g, "-");
  if (!q) return [];
  return all
    .map((p) => ({ p, score: score(p.name, q) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.p.idleSeconds - b.p.idleSeconds)
    .map((r) => r.p);
}
