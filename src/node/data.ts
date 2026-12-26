import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const home = os.homedir();

/**
 * Thunder Vision's own state: uploads, the plan-usage cache and recent
 * machine stats. Outside the app folder, so nothing it writes lands where tsc, eslint and the dev
 * watcher look.
 */
export const DATA_DIR = path.resolve(
  /*turbopackIgnore: true*/ process.env.TV_DATA_DIR?.replace(
    /^~(?=\/|$)/,
    home,
  ) || path.join(home, ".thunder-vision"),
);

/** Whole or not at all. `mode` for what others on the machine mustn't read. */
export function writeJson(file: string, data: unknown, mode?: number) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode });
  renameSync(tmp, file);
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}
