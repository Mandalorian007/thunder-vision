"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  HISTORY_MS,
  level,
  type Level,
  type Metric,
  SAMPLE_MS,
  type Sample,
  type Stats,
} from "@/lib/stats";
import { cn } from "@/lib/utils";

const METRICS: { key: Metric; label: string }[] = [
  { key: "cpu", label: "CPU" },
  { key: "mem", label: "RAM" },
  { key: "disk", label: "Disk" },
];

/** A device's health, kept fresh while the page is visible; null if unknown. */
export function useStats(device: string | null): Stats | null {
  const [seen, setSeen] = useState<{ device: string; stats: Stats | null }>();
  useEffect(() => {
    if (!device) return;
    let stopped = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      let stats: Stats | null = null;
      try {
        const res = await fetch(
          `/api/stats?device=${encodeURIComponent(device)}`,
          { cache: "no-store" },
        );
        if (res.ok) stats = await res.json();
      } catch {}
      // A miss clears it: old numbers would pass for the machine's state now.
      if (!stopped) setSeen({ device, stats });
    };
    refresh();
    const id = setInterval(refresh, SAMPLE_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [device]);
  return seen && seen.device === device ? seen.stats : null;
}

const TEXT: Record<Level, string> = {
  ok: "",
  warning: "text-bolt",
  critical: "text-destructive",
};
const INK: Record<Level, string> = {
  ok: "text-primary",
  warning: "text-bolt",
  critical: "text-destructive",
};

const gb = (bytes: number, unit: number) => {
  const n = bytes / unit;
  return n >= 1000 ? `${(n / 1000).toFixed(1)} TB` : `${Math.round(n)} GB`;
};

/** The line under a metric's name: what the percentage is a share of. */
function detail(stats: Stats, metric: Metric) {
  if (metric === "cpu") return `${stats.cores} cores`;
  // Disks are sold and shown in powers of ten, memory in powers of two.
  if (metric === "disk") return `${gb(stats.diskFree, 1e9)} free`;
  const total = gb(stats.memTotal, 2 ** 30);
  return stats.pressure && stats.pressure !== "normal"
    ? `${total} · ${stats.pressure === "critical" ? "critical" : "high"} pressure`
    : total;
}

/**
 * The history as `count` averages, each over its own stretch of the half
 * hour. Raw samples are a fraction of a pixel apart in a header chart, where
 * a busy CPU's brief dips read as bars hanging from the top.
 */
function smooth(samples: Sample[], count: number): Sample[] {
  const end = samples[samples.length - 1].at;
  const width = HISTORY_MS / count;
  const groups: Sample[][] = [];
  for (const s of samples) {
    const back = Math.min(count - 1, Math.floor((end - s.at) / width));
    (groups[back] ??= []).push(s);
  }
  return groups
    .map((group, back) => {
      const mean = (key: Metric) =>
        group.reduce((sum, s) => sum + s[key], 0) / group.length;
      return {
        at: end - back * width,
        cpu: mean("cpu"),
        mem: mean("mem"),
        disk: mean("disk"),
      };
    })
    .filter(Boolean)
    .reverse();
}

/**
 * The last half hour, 0–100% bottom to top, the newest sample at the right
 * edge. Time the machine was asleep stays blank. `points` averages it down to
 * that many, for the small ones.
 */
function Chart({
  samples: raw,
  metric,
  points: count,
  className,
}: {
  samples: Sample[];
  metric: Metric;
  points?: number;
  className?: string;
}) {
  const samples = count ? smooth(raw, count) : raw;
  const gap = count ? 1.5 * (HISTORY_MS / count) : 3 * SAMPLE_MS;
  const end = samples[samples.length - 1].at;
  const runs: string[][] = [];
  samples.forEach((s, i) => {
    if (i === 0 || s.at - samples[i - 1].at > gap) runs.push([]);
    const x = 100 * (1 - (end - s.at) / HISTORY_MS);
    runs[runs.length - 1].push(
      `${x.toFixed(2)},${(100 - s[metric]).toFixed(1)}`,
    );
  });
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden
      className={cn("overflow-visible", className)}
    >
      {runs.map((points) => (
        <polyline
          key={points[0]}
          points={points.join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

function ago(ms: number) {
  const m = Math.round(ms / 60_000);
  return m < 1 ? "now" : `${m}m ago`;
}

/** One metric in the panel. Pointing at the chart reads out that moment. */
function Row({
  stats,
  metric,
  label,
}: {
  stats: Stats;
  metric: Metric;
  label: string;
}) {
  // A time, not an index: the samples shift along while it's open.
  const [back, setBack] = useState<number | null>(null);
  const { samples } = stats;
  const last = samples[samples.length - 1];
  const picked =
    back === null
      ? null
      : samples.reduce((a, b) =>
          Math.abs(last.at - b.at - back) < Math.abs(last.at - a.at - back)
            ? b
            : a,
        );
  const now = level(stats, metric);
  const peak = Math.max(...samples.map((s) => s[metric]));
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setBack((1 - (e.clientX - box.left) / box.width) * HISTORY_MS);
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {detail(stats, metric)}
        </span>
        <span className="shrink-0 text-muted-foreground">
          {picked ? ago(last.at - picked.at) : `peak ${Math.round(peak)}%`}
        </span>
        <span
          className={cn(
            "w-9 shrink-0 text-right font-mono tabular-nums",
            !picked && TEXT[now],
          )}
        >
          {Math.round((picked ?? last)[metric])}%
        </span>
      </div>
      <div
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={() => setBack(null)}
        className="relative h-10 touch-pan-y border-b"
      >
        <Chart
          samples={samples}
          metric={metric}
          className={cn("size-full", INK[now])}
        />
        {picked && (
          <span
            aria-hidden
            className="absolute inset-y-0 w-px bg-foreground/60"
            style={{ right: `${(100 * (last.at - picked.at)) / HISTORY_MS}%` }}
          />
        )}
      </div>
    </div>
  );
}

/**
 * How the session's machine is doing, for a glance before starting something
 * heavy. `compact` (phones) is just the CPU and RAM lines; both open the full charts.
 */
export function DeviceStats({
  device,
  stats,
  compact = false,
  onCloseFocus,
}: {
  device: string;
  stats: Stats | null;
  compact?: boolean;
  /** Where focus goes when the panel closes. */
  onCloseFocus(): void;
}) {
  if (!stats) return null;
  const { samples } = stats;
  const last = samples[samples.length - 1];
  const summary = METRICS.map(
    ({ key, label }) =>
      `${label} ${Math.round(last[key])}%${level(stats, key) === "ok" ? "" : ` (${level(stats, key)})`}`,
  ).join(", ");

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? "icon" : "sm"}
          aria-label={`${device} health: ${summary}`}
          className={cn(
            "shrink-0 text-muted-foreground",
            compact
              ? "size-8 pointer-coarse:size-10"
              : "h-7 gap-3 px-2 text-xs font-normal pointer-coarse:h-10",
          )}
        >
          {compact ? (
            <span className="flex h-5 w-6 flex-col gap-1">
              {METRICS.filter(
                // A disk's line is flat, so it only shows once it's a problem.
                ({ key }) => key !== "disk" || level(stats, key) !== "ok",
              ).map(({ key }) => (
                <span key={key} className="min-h-0 flex-1">
                  <Chart
                    samples={samples}
                    metric={key}
                    points={10}
                    className={cn("size-full", INK[level(stats, key)])}
                  />
                </span>
              ))}
            </span>
          ) : (
            METRICS.map(({ key, label }) => (
              <span key={key} className="flex items-center gap-1.5">
                {label}
                <span
                  className={cn(
                    "min-w-[4ch] text-right font-mono text-foreground/80 tabular-nums",
                    TEXT[level(stats, key)],
                  )}
                >
                  {Math.round(last[key])}%
                </span>
                {/* A disk hardly moves in half an hour; its chart is in the panel. */}
                {key !== "disk" && (
                  // Sized by the span: Button shrinks a bare svg to an icon.
                  <span className="hidden h-4 w-14 py-0.5 lg:block">
                    <Chart
                      samples={samples}
                      metric={key}
                      points={20}
                      className={cn("size-full", INK[level(stats, key)])}
                    />
                  </span>
                )}
              </span>
            ))
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 max-w-[calc(100vw-1rem)] gap-3 p-3"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onCloseFocus();
        }}
      >
        <PopoverTitle className="truncate">{device}</PopoverTitle>
        {METRICS.map(({ key, label }) => (
          <Row key={key} stats={stats} metric={key} label={label} />
        ))}
        <div className="-mt-2 flex justify-between text-[11px] text-muted-foreground">
          <span>30m ago</span>
          <span>now</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
