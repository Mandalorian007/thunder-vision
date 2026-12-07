// For the shell scripts (see lib.sh):
//   node scripts/config.mjs sh             the settings as `export` lines,
//                                          minus what the environment sets
//   node scripts/config.mjs path           where the config file is
//   node scripts/config.mjs migrate .env   write the config file from an old
//                                          .env, unless one exists already
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { stringify } from "smol-toml";
import { SETTINGS, configPath, readConfig } from "../src/server/config.mjs";

const [mode, arg] = process.argv.slice(2);
const quote = (s) => `'${s.replaceAll("'", `'\\''`)}'`;

try {
  if (mode === "path") {
    console.log(configPath());
  } else if (mode === "sh") {
    for (const [name, value] of Object.entries(readConfig())) {
      if (process.env[name] === undefined) {
        console.log(`export ${name}=${quote(value)}`);
      }
    }
  } else if (mode === "migrate") {
    const file = configPath();
    if (existsSync(file) || !arg || !existsSync(arg)) process.exit(0);
    const env = parseEnv(readFileSync(arg, "utf8"));
    const doc = {};
    for (const [key, [name, kind]] of Object.entries(SETTINGS)) {
      const raw = env[name]?.trim();
      if (!raw) continue;
      const value =
        kind === "number"
          ? Number(raw)
          : kind === "list"
            ? raw.split(",").map((s) => s.trim())
            : kind === "table"
              ? Object.fromEntries(
                  raw.split(",").map((pair) => {
                    const at = pair.indexOf("=");
                    return [
                      pair.slice(0, at).trim(),
                      pair.slice(at + 1).trim(),
                    ];
                  }),
                )
              : raw;
      const [table, leaf] = key.includes(".") ? key.split(".") : [null, key];
      if (table) (doc[table] ??= {})[leaf] = value;
      else doc[leaf] = value;
    }
    // Plain keys before tables, or TOML would read them into the last table.
    const top = Object.fromEntries(
      Object.entries(doc).sort(
        ([, a], [, b]) =>
          Number(typeof a === "object" && !Array.isArray(a)) -
          Number(typeof b === "object" && !Array.isArray(b)),
      ),
    );
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      `# Thunder Vision settings for this machine. Every line is optional;\n` +
        `# config.example.toml in the repo lists them all.\n\n${stringify(top)}\n`,
      { mode: 0o600, flag: "wx" },
    );
    console.error(`Wrote ${file} from ${arg}`);
  } else {
    console.error("usage: config.mjs sh | path | migrate <.env>");
    process.exit(2);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
