import { execFile } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { readFile, statfs } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  HISTORY_MS,
  SAMPLE_MS,
  type Sample,
  type Stats,
} from "../shared/stats";
import { DATA_DIR } from "../node/data";

// This machine's CPU, memory and disk, sampled for as long as the device
// runs. Each sample is also added to a file, so a restart or a deploy picks
// the half hour back up.

const run = promisify(execFile);
const samples: Sample[] = [];
let latest: Omit<Stats, "samples"> | null = null;

const percent = (part: number, whole: number) =>
  whole > 0
    ? Math.round(Math.min(1, Math.max(0, part / whole)) * 1000) / 10
    : 0;

function cpuTimes() {
  let idle = 0;
  let total = 0;
  for (const { times } of os.cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

let before = cpuTimes();
/** Busy share of all cores since the last call. */
function cpu() {
  const now = cpuTimes();
  const total = now.total - before.total;
  const busy = total - (now.idle - before.idle);
  before = now;
  return percent(busy, total);
}

/**
 * os.freemem() leaves out memory the OS would hand back at once (file cache),
 * so it reads as nearly full on any machine that's been up a while.
 */
async function memory(): Promise<{
  used: number;
  pressure: Stats["pressure"];
}> {
  if (process.platform === "darwin") {
    const [vm, pressure] = await Promise.all([
      run("/usr/bin/vm_stat", { timeout: 5000 }),
      run("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"], {
        timeout: 5000,
      }),
    ]);
    const size = Number(/page size of (\d+)/.exec(vm.stdout)?.[1]);
    const pages = (label: string) =>
      Number(new RegExp(`^${label}:\\s+(\\d+)`, "m").exec(vm.stdout)?.[1]);
    // Activity Monitor's "Memory Used": app + wired + compressed.
    const used =
      size *
      (pages("Anonymous pages") -
        pages("Pages purgeable") +
        pages("Pages wired down") +
        pages("Pages occupied by compressor"));
    if (!Number.isFinite(used)) throw new Error("couldn't read vm_stat");
    const said = Number(pressure.stdout);
    return {
      used,
      pressure: said >= 4 ? "critical" : said >= 2 ? "warning" : "normal",
    };
  }
  if (process.platform === "linux") {
    const info = await readFile("/proc/meminfo", "utf8");
    const available = Number(/^MemAvailable:\s+(\d+)/m.exec(info)?.[1]) * 1024;
    if (Number.isFinite(available)) {
      return { used: os.totalmem() - available, pressure: null };
    }
  }
  return { used: os.totalmem() - os.freemem(), pressure: null };
}

async function sample() {
  const [mem, disk] = await Promise.all([memory(), statfs(os.homedir())]);
  const at = Date.now();
  samples.push({
    at,
    cpu: cpu(),
    mem: percent(mem.used, os.totalmem()),
    disk: percent(disk.blocks - disk.bavail, disk.blocks),
  });
  while (samples[0].at < at - HISTORY_MS) samples.shift();
  latest = {
    cores: os.cpus().length,
    memTotal: os.totalmem(),
    diskFree: disk.bavail * disk.bsize,
    pressure: mem.pressure,
  };
}

const MAX_SAMPLES = HISTORY_MS / SAMPLE_MS;
let file = "";
let lines = 0;

const isSample = (s: Partial<Sample> | null): s is Sample =>
  [s?.at, s?.cpu, s?.mem, s?.disk].every(Number.isFinite);

/** What an earlier run left behind, minus anything too old or unreadable. */
function restore() {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return; // First run.
  }
  const now = Date.now();
  for (const line of text.split("\n")) {
    try {
      const s = JSON.parse(line);
      if (isSample(s) && s.at <= now && s.at >= now - HISTORY_MS)
        samples.push(s);
    } catch {}
  }
}

/** The file over again with only what's remembered now. */
function rewrite() {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, samples.map((s) => JSON.stringify(s) + "\n").join(""));
  renameSync(tmp, file);
  lines = samples.length;
}

/** One short line per sample; the file is trimmed once it's twice as long. */
function save() {
  if (lines === 0 || lines >= 2 * MAX_SAMPLES) return rewrite();
  appendFileSync(file, JSON.stringify(samples[samples.length - 1]) + "\n");
  lines++;
}

/**
 * Starts sampling, for the life of the process. The port names the file, so
 * `pnpm dev` and a release's trial run stay out of the live device's history.
 */
export function watchStats(port: number) {
  file = path.join(DATA_DIR, "stats", `${port}.jsonl`);
  restore();
  let failing = false;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await sample();
      save();
      failing = false;
    } catch (err) {
      // Once per bad spell, not every ten seconds.
      if (!failing) console.error("[thunder-vision] stats failed", err);
      failing = true;
    } finally {
      busy = false;
    }
  };
  // CPU is measured between two looks, so the first needs a moment.
  setTimeout(tick, 1000);
  setInterval(tick, SAMPLE_MS);
}

/** Null until the first sample, and once the newest is too old to trust. */
export function getStats(): Stats | null {
  const last = samples[samples.length - 1];
  if (!latest || Date.now() - last.at > 3 * SAMPLE_MS) return null;
  return { ...latest, samples };
}
