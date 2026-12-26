import path from "node:path";
import { DATA_DIR, readJson, writeJson } from "../node/data";

// The machines paired with this hub (pairing.ts), each with its own secret,
// so one that's lost or removed opens nothing else. Kept in a file only this
// user can read, and read on each call: adding one needs no restart, and the
// page's API and the terminal relay (two bundles) always agree.

export type Paired = { id: string; url: string; secret: string };

const FILE = path.join(/*turbopackIgnore: true*/ DATA_DIR, "devices.json");

export function paired(): Paired[] {
  const list = readJson<Paired[]>(FILE);
  return Array.isArray(list) ? list : [];
}

export function savePaired(list: Paired[]) {
  writeJson(FILE, list, 0o600);
}
