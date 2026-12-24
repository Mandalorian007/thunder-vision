// Status reports: HTML files a project keeps in `.thunder-vision/` at the top
// of its checkout. Shared by the device, the hub and the page.

export const REPORTS_DIR = ".thunder-vision";

/** What the Status tab opens on, when there is one. */
export const MAIN_PAGE = "status.html";

export type ReportPage = {
  /** The file name, e.g. "status.html". */
  name: string;
  modifiedAt: number;
  /** By the device's own clock, so skew between machines doesn't show. */
  ageSeconds: number;
};

export type Reports = {
  /** The folder, as "~/repos/my-app/.thunder-vision". May not exist yet. */
  dir: string;
  /** Whether the folder is there. */
  ready: boolean;
  /** MAIN_PAGE first, then newest first. */
  pages: ReportPage[];
};

/**
 * Where the reports port serves a file: /<device>/~/repos/my-app/.thunder-vision/x.html.
 * It is the file's own path, so relative links work as they do on disk and
 * the address outlives the session.
 */
export function reportPath(device: string, dir: string, name: string) {
  return `/${[device, ...dir.replace(/^\//, "").split("/"), name]
    .map(encodeURIComponent)
    .join("/")}`;
}
