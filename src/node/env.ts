import { realpathSync } from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.mjs";

// Imported first by server.ts and device.ts, so the settings in
// ~/.thunder-vision/config.toml are in place before any module reads
// process.env. Variables already set in the environment win over the file.
loadConfig();

// A release runs from …/releases/<id> (see scripts/release.sh); the id is
// shown in the user menu so you can tell what's being served.
const cwd = realpathSync(/*turbopackIgnore: true*/ process.cwd());
if (path.basename(path.dirname(cwd)) === "releases") {
  process.env.TV_RELEASE ??= path.basename(cwd);
}
