// Names of tmux sessions, shared by the page and the devices.

/** tmux silently rewrites "." and ":" in session names; do it up front. */
export function toSessionName(raw: string) {
  return raw.trim().replace(/[.:\s]+/g, "_");
}

/** "my-app" → "my-app-2" if taken, then -3…: a second session in a project. */
export function uniqueName(base: string, taken: Iterable<string>) {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}
