// Names of sessions and new projects, shared by the page and the devices.

/** tmux silently rewrites "." and ":" in session names; do it up front. */
export function toSessionName(raw: string) {
  return raw.trim().replace(/[.:\s]+/g, "_");
}

/**
 * What a new project's folder would be called: "My app" → "My-app". Null for
 * what can't be one folder's name, or would be left out of the list.
 */
export function toProjectName(raw: string) {
  const name = raw.trim().replace(/\s+/g, "-");
  return /^[\p{L}\p{N}_][\p{L}\p{N}\p{M}._-]{0,99}$/u.test(name) &&
    name !== "node_modules"
    ? name
    : null;
}

/** "my-app" → "my-app-2" if taken, then -3…: a second session in a project. */
export function uniqueName(base: string, taken: Iterable<string>) {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}
