/** Messages the browser sends over /ws/pty. Server output is raw text frames. */
export type ClientMessage =
  | { t: "i"; d: string } // keystrokes / pasted input
  | { t: "r"; cols: number; rows: number }; // terminal resized

/** The largest file the paperclip sends, checked by the hub and the device. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Close codes the client uses to decide whether to reconnect. */
export const CLOSE = {
  /** tmux client exited: session killed or detached with prefix+d. */
  DETACHED: 4000,
  NO_SESSION: 4404,
  FORBIDDEN: 4403,
  /** The session's device can't be reached right now; worth retrying. */
  OFFLINE: 4502,
} as const;
