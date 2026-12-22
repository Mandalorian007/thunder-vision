// A device's health, shared by the device that samples it and the page.

export const SAMPLE_MS = 10_000;
/** How far back a device remembers. */
export const HISTORY_MS = 30 * 60_000;

/** Percentages, 0–100, at a time on the device's own clock. */
export type Sample = { at: number; cpu: number; mem: number; disk: number };
export type Metric = "cpu" | "mem" | "disk";

export type Stats = {
  cores: number;
  memTotal: number;
  diskFree: number;
  /**
   * macOS's own verdict on memory. It fills RAM on purpose, so a high
   * percentage alone says little there. Null where the OS doesn't say.
   */
  pressure: "normal" | "warning" | "critical" | null;
  /** Oldest first, never empty. */
  samples: Sample[];
};

export type Level = "ok" | "warning" | "critical";

/** Disks sit fuller than CPUs do before it matters. */
const LIMITS: Record<Metric, [warning: number, critical: number]> = {
  cpu: [75, 90],
  mem: [80, 92],
  disk: [85, 95],
};

/** How worried to be about a metric right now. */
export function level(stats: Stats, metric: Metric): Level {
  if (metric === "mem" && stats.pressure) {
    return stats.pressure === "normal" ? "ok" : stats.pressure;
  }
  const value = stats.samples[stats.samples.length - 1][metric];
  const [warning, critical] = LIMITS[metric];
  return value >= critical ? "critical" : value >= warning ? "warning" : "ok";
}
