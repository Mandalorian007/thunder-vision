// @ts-check
// Settings for this machine: ~/.thunder-vision/config.toml (see
// config.example.toml). Plain JS because the servers and the release scripts
// both read it. Each setting lands in the environment variable the code
// already reads, and a variable that is already set wins over the file.
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse } from "smol-toml";

/** @typedef {"string" | "number" | "list" | "table"} Kind */

/** config.toml key → [environment variable, kind]. @type {Record<string, [string, Kind]>} */
export const SETTINGS = {
  name: ["TV_DEVICE_NAME", "string"],
  role: ["TV_ROLE", "string"],
  root: ["TV_ROOT", "string"],
  agent: ["TV_AGENT", "string"],
  data_dir: ["TV_DATA_DIR", "string"],
  allowed_logins: ["TV_ALLOWED_LOGINS", "list"],
  launchd_label: ["TV_LAUNCHD_LABEL", "string"],
  "hub.port": ["PORT", "number"],
  "hub.reports_port": ["TV_REPORTS_PORT", "number"],
  "device.port": ["TV_DEVICE_PORT", "number"],
  "device.secret": ["TV_DEVICE_SECRET", "string"],
  devices: ["TV_DEVICES", "table"],
  "bin.tmux": ["TMUX_BIN", "string"],
  "bin.claude": ["CLAUDE_BIN", "string"],
  "bin.whisper_server": ["WHISPER_SERVER_BIN", "string"],
  "bin.whisper": ["WHISPER_BIN", "string"],
  "bin.ffmpeg": ["FFMPEG_BIN", "string"],
  "voice.model": ["TV_WHISPER_MODEL", "string"],
  "voice.draft_model": ["TV_WHISPER_DRAFT_MODEL", "string"],
  "voice.lang": ["TV_WHISPER_LANG", "string"],
  "dev.port": ["TV_DEV_PORT", "number"],
  "dev.device_port": ["TV_DEV_DEVICE_PORT", "number"],
  "dev.reports_port": ["TV_DEV_REPORTS_PORT", "number"],
};

export function configPath() {
  return (
    process.env.TV_CONFIG ||
    path.join(os.homedir(), ".thunder-vision", "config.toml")
  );
}

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isTable = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * One setting as the string its variable holds, or a complaint.
 * @param {string} key @param {Kind} kind @param {unknown} v
 */
function asEnv(key, kind, v) {
  const strings = (/** @type {unknown[]} */ xs) =>
    xs.every((x) => typeof x === "string" && !/[,\n]/.test(x));
  if (kind === "string" && typeof v === "string") return v;
  if (kind === "number" && Number.isInteger(v)) return String(v);
  if (kind === "list" && Array.isArray(v) && strings(v)) return v.join(",");
  if (kind === "table" && isTable(v) && strings(Object.values(v))) {
    return Object.entries(v)
      .map(([name, url]) => `${name}=${url}`)
      .join(",");
  }
  const want = {
    string: "a string",
    number: "a whole number",
    list: "a list of strings",
    table: 'a table of name = "url" lines',
  }[kind];
  throw new Error(`${key} should be ${want}`);
}

/**
 * The file as { VARIABLE: value }, without touching the environment. No
 * file means no settings; a file that can't be read as intended throws,
 * since guessing at a shell server's settings is worse than not starting.
 * @returns {Record<string, string>}
 */
export function readConfig(file = configPath()) {
  if (!existsSync(file)) return {};
  /** @type {Record<string, string>} */
  const out = {};
  try {
    const doc = parse(readFileSync(file, "utf8"));
    for (const [key, value] of Object.entries(doc)) {
      const pairs =
        isTable(value) && !SETTINGS[key]
          ? Object.entries(value).map(([k, v]) => [`${key}.${k}`, v])
          : [[key, value]];
      for (const [k, v] of pairs) {
        const setting = SETTINGS[/** @type {string} */ (k)];
        if (!setting) throw new Error(`${k} isn't a setting`);
        out[setting[0]] = asEnv(/** @type {string} */ (k), setting[1], v);
      }
    }
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(`${file}: ${why}`);
  }
  return out;
}

/** Put the file's settings in the environment, under what's already set. */
export function loadConfig() {
  for (const [name, value] of Object.entries(readConfig())) {
    process.env[name] ??= value;
  }
}
