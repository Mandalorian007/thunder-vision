import type { TmuxSession } from "@/server/tmux";

// Shared by the hub (the UI's server), the devices it reaches, and the page.

/** Bumped when a hub and a device can no longer talk to each other. */
export const DEVICE_PROTOCOL = 1;

/** A machine whose tmux sessions show up here, as the hub last saw it. */
export type Device = {
  /** Its name in TV_DEVICES, or TV_DEVICE_NAME for the hub's own. */
  id: string;
  /** The one the hub itself runs on. */
  local: boolean;
  /** Has a battery, as far as it can tell; picks its icon. */
  laptop: boolean;
  online: boolean;
  /** Why it's out, for the user: "offline", "needs an update"… */
  problem: string | null;
};

/** A tmux session and the device it runs on. */
export type Session = TmuxSession & {
  device: string;
  /** `device:name`. Session names never hold a colon, so it splits cleanly. */
  id: string;
};

/** What every sessions call answers with. */
export type Fleet = { sessions: Session[]; devices: Device[] };

export const sessionId = (device: string, name: string) => `${device}:${name}`;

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
