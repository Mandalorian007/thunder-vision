import type { ProjectInfo } from "./projects";

// Shared by the hub (the UI's server), the devices it reaches, and the page.

/** Bumped when a hub and a device can no longer talk to each other. */
export const DEVICE_PROTOCOL = 2;

/** A machine whose projects show up here, as the hub last saw it. */
export type Device = {
  /** What the hub calls it, or TV_DEVICE_NAME for the hub's own. */
  id: string;
  /** The one the hub itself runs on. */
  local: boolean;
  /** Has a battery, as far as it can tell; picks its icon. */
  laptop: boolean;
  online: boolean;
  /** Why it's out, for the user: "offline", "needs an update"… */
  problem: string | null;
  /** When it last answered, if it's out and ever did. */
  seenAt: number | null;
  /** The release it runs, or null: from source, or it hasn't said. */
  release: string | null;
  /** It can pull and release the latest when asked. */
  canUpdate: boolean;
  /** Added from the page, so it can be renamed and removed there. */
  paired: boolean;
};

/** The tmux session an update runs in. */
export const UPDATE_SESSION = "update-thunder-vision";

/** "20261225-091500-fe9d680-dirty" → "fe9d680". */
export const commitOf = (release: string | null) =>
  /-([0-9a-f]{7,40})(-dirty)?$/.exec(release ?? "")?.[1] ?? null;

/** Whether two releases are of different commits, as far as they say. */
export function differs(a: string | null, b: string | null) {
  const [x, y] = [commitOf(a), commitOf(b)];
  // git may shorten the same commit to different lengths on two machines.
  return !!x && !!y && !x.startsWith(y) && !y.startsWith(x);
}

/** A tmux session, as its device describes it. */
export type TmuxSession = {
  name: string;
  /** The folder of the project it belongs to, as "~/repos/my-app". */
  dir: string;
  /** Seconds since the current window last printed anything. */
  idleSeconds: number;
  createdAt: number;
  /** The active pane is in copy mode: scrolled back, not showing live output. */
  inMode: boolean;
  /** Its place in the sidebar, once dragged; null sorts after, by age. */
  order: number | null;
};

/** What a device answers GET /v1/fleet with. */
export type DeviceReply = {
  protocol: number;
  laptop: boolean;
  /** Absent from releases before pairing. */
  release?: string | null;
  canUpdate?: boolean;
  projects: ProjectInfo[];
  sessions: TmuxSession[];
};

/** A tmux session and the device it runs on. */
export type Session = TmuxSession & {
  device: string;
  /** `device:name`. Session names never hold a colon, so it splits cleanly. */
  id: string;
  /** The id of the project it belongs to. */
  project: string;
};

/** A project on one device: the same repo on another is another project. */
export type Project = ProjectInfo & {
  device: string;
  /** Whether its device answered. */
  online: boolean;
  /** `device:~/repos/my-app`. Session names hold no "/", so ids never mix. */
  id: string;
};

/**
 * What the poll and every change answer with. A device that is out keeps its
 * projects, as last seen, but no sessions.
 */
export type Fleet = {
  devices: Device[];
  projects: Project[];
  sessions: Session[];
};

export const sessionId = (device: string, name: string) => `${device}:${name}`;
export const projectId = (device: string, dir: string) => `${device}:${dir}`;

/** "Sams-MacBook-Pro" → "sams-macbook-pro": safe in a URL and an id. */
export function toDeviceId(raw: string) {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "device"
  );
}

/** Dragged ones first, in their order; the rest after, oldest first. */
export function bySidebarOrder(
  a: Pick<TmuxSession, "order" | "createdAt">,
  b: Pick<TmuxSession, "order" | "createdAt">,
) {
  return (
    (a.order ?? Infinity) - (b.order ?? Infinity) || a.createdAt - b.createdAt
  );
}
