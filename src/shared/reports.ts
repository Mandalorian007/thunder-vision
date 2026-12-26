// Status reports: HTML files a project keeps in `.thunder-vision/` at the top
// of its checkout. Shared by the device, the hub and the page.

export const REPORTS_DIR = ".thunder-vision";

/** Where the reports port serves a device's maps. No device id has a "_". */
export const MAPS_PATH = "/_map/";

/** The page of one map, by the name POST /api/maps gave. */
export const mapPath = (device: string, map: string) =>
  `${MAPS_PATH}${encodeURIComponent(device)}/player.html?repo=${encodeURIComponent(map)}`;

/** What the Status view opens on, when there is one. */
export const MAIN_PAGE = "status.html";

export type ReportPage = {
  /** The folder it is in: the project's, or one of its worktrees'. */
  dir: string;
  /** The worktree's branch; null for the project's own pages. */
  branch: string | null;
  /** The file name, e.g. "status.html". */
  name: string;
  modifiedAt: number;
  /** By the device's own clock, so skew between machines doesn't show. */
  ageSeconds: number;
};

export type Reports = {
  /** The project's folder, "~/repos/my-app/.thunder-vision". May not exist. */
  dir: string;
  /** The project's own MAIN_PAGE first, then newest first. */
  pages: ReportPage[];
};

/**
 * Where the reports port serves a file: /<device>/~/repos/my-app/.thunder-vision/x.html.
 * It is the file's own path, so relative links work as they do on disk and
 * it never depends on what is running.
 */
export function reportPath(device: string, dir: string, name: string) {
  return `/${[device, ...dir.replace(/^\//, "").split("/"), name]
    .map(encodeURIComponent)
    .join("/")}`;
}
