import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./data";

let cached: string | null = null;

/**
 * What the hub shows a device to be let in. TV_DEVICE_SECRET when set (it has
 * to be, to pair two machines); otherwise one made on first use and kept in
 * the data folder, which is all a hub and a device on the same machine need.
 */
export function deviceSecret() {
  if (cached) return cached;
  const fromEnv = process.env.TV_DEVICE_SECRET?.trim();
  if (fromEnv) return (cached = fromEnv);
  const file = path.join(/*turbopackIgnore: true*/ DATA_DIR, "device-secret");
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    // wx: the hub and the device start together; only one of them writes it.
    writeFileSync(file, randomBytes(32).toString("base64url") + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
  return (cached = readFileSync(file, "utf8").trim());
}

/** `Authorization: Bearer …` carries the secret, compared in constant time. */
export function secretMatches(authorization: string | null | undefined) {
  const given = Buffer.from(
    /^Bearer (.+)$/.exec(authorization ?? "")?.[1] ?? "",
  );
  const wanted = Buffer.from(deviceSecret());
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
