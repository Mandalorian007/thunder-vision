// `pnpm dev`: a hub and a device with live reload, on their own ports, so
// work in progress never touches the released app on 7700/7710. Both watch
// their sources; the hub also gets Next's HMR.
import { spawn } from "node:child_process";
import { configPath, readConfig } from "../src/server/config.mjs";

const config = readConfig();
const hubPort = process.env.TV_DEV_PORT || config.TV_DEV_PORT || "7701";
const devicePort =
  process.env.TV_DEV_DEVICE_PORT || config.TV_DEV_DEVICE_PORT || "7711";
const reportsPort =
  process.env.TV_DEV_REPORTS_PORT ||
  config.TV_DEV_REPORTS_PORT ||
  String(Number(hubPort) + 2);
const env = {
  ...process.env,
  NODE_ENV: "development",
  PORT: hubPort,
  TV_DEVICE_PORT: devicePort,
  TV_REPORTS_PORT: reportsPort,
};
// Saving the config file restarts both.
const tsx = ["watch", "--clear-screen=false", "--include", configPath()];
const children = [
  spawn("tsx", [...tsx, "device.ts"], { stdio: "inherit", env }),
  // tsx only watches what server.ts imports; next.config.ts is loaded by Next.
  spawn("tsx", [...tsx, "--include", "next.config.ts", "server.ts"], {
    stdio: "inherit",
    env,
  }),
];

let stopping = false;
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  process.exitCode = code;
};
for (const child of children) child.on("exit", (code) => stop(code ?? 1));
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
