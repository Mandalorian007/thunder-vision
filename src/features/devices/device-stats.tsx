"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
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
} from "@/shared/stats";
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
  warning: "text-warn",
  critical: "text-bad",
};
const INK: Record<Level, string> = {
  ok: "text-primary",
  warning: "text-warn",
  critical: "text-bad",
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
 * The last half hour, 0–100% bottom to top, the newest sample at the right
 * edge. Time the machine was asleep stays blank.
 */
function Chart({
  samples,
  metric,
  className,
}: {
  samples: Sample[];
  metric: Metric;
  className?: string;
}) {
  const end = samples[samples.length - 1].at;
  const runs: string[][] = [];
  samples.forEach((s, i) => {
    if (i === 0 || s.at - samples[i - 1].at > 3 * SAMPLE_MS) runs.push([]);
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

/** The half-hour charts, with the machine's name over them. */
export function HealthPanel({
  device,
  stats,
}: {
  device: string;
  stats: Stats;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2 text-sm">
        <span className="min-w-0 truncate font-medium">{device}</span>
        <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
          last 30 min
        </span>
      </div>
      {METRICS.map(({ key, label }) => (
        <Row key={key} stats={stats} metric={key} label={label} />
      ))}
    </div>
  );
}

/** Whether anything about the machine deserves a look, and how badly. */
export function worst(stats: Stats | null): Level {
  const levels = stats ? METRICS.map(({ key }) => level(stats, key)) : [];
  return levels.includes("critical")
    ? "critical"
    : levels.includes("warning")
      ? "warning"
      : "ok";
}

/** The three percentages, to read at a glance in a list of machines. */
export function MiniStats({ stats }: { stats: Stats }) {
  const last = stats.samples[stats.samples.length - 1];
  return (
    <dl className="flex shrink-0 gap-2 font-mono text-xs text-muted-foreground tabular-nums">
      {METRICS.map(({ key, label }) => (
        <div
          key={key}
          className="flex min-w-[4ch] flex-col items-center gap-0.5 leading-none"
        >
          <dt className="font-sans text-[9px] leading-none font-medium tracking-wide uppercase opacity-80">
            {label}
          </dt>
          <dd className={TEXT[level(stats, key)]}>{Math.round(last[key])}%</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * How the session's machine is doing, for a glance before starting something
 * heavy: CPU, RAM and disk, always in that order. Pointing at them shows the
 * charts; a click or tap keeps those open. On phones it's in the user menu.
 */
export function DeviceStats({
  device,
  stats,
  onCloseFocus,
}: {
  device: string;
  stats: Stats | null;
  /** Where focus goes when a clicked-open panel closes. */
  onCloseFocus(): void;
}) {
  const [open, setOpen] = useState<"hover" | "pinned" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // A click inside a status page never reaches this window; its blur does.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    window.addEventListener("blur", close);
    return () => window.removeEventListener("blur", close);
  }, [open]);

  if (!stats) return null;
  const last = stats.samples[stats.samples.length - 1];
  const summary = METRICS.map(
    ({ key, label }) =>
      `${label} ${Math.round(last[key])}%${level(stats, key) === "ok" ? "" : ` (${level(stats, key)})`}`,
  ).join(", ");

  // The delays skip a pointer passing by, and let it cross to the panel.
  const hover = (over: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => setOpen((o) => (o === "pinned" ? o : over ? "hover" : null)),
      150,
    );
  };
  return (
    <Popover
      open={!!open}
      onOpenChange={(next) => {
        clearTimeout(timer.current);
        if (!next && open === "pinned") onCloseFocus();
        setOpen(next ? "pinned" : null);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${device} health: ${summary}`}
          onPointerEnter={hover(true)}
          onPointerLeave={hover(false)}
          onClick={(e) => {
            // Already open from hovering: a click keeps it, not closes it.
            if (open !== "hover") return;
            e.preventDefault();
            clearTimeout(timer.current);
            setOpen("pinned");
          }}
          className="h-8 shrink-0 gap-1 px-1.5 font-mono text-xs font-normal text-muted-foreground tabular-nums pointer-coarse:h-10"
        >
          {METRICS.map(({ key, label }) => (
            <span
              key={key}
              className="flex min-w-[4ch] flex-col items-center gap-0.5 leading-none"
            >
              <span className="font-sans text-[9px] leading-none font-medium tracking-wide uppercase opacity-80">
                {label}
              </span>
              <span className={TEXT[level(stats, key)]}>
                {Math.round(last[key])}%
              </span>
            </span>
          ))}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 max-w-[calc(100vw-1rem)] p-3"
        onPointerEnter={hover(true)}
        onPointerLeave={hover(false)}
        // Hovering must not take the keyboard from the terminal.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <HealthPanel device={device} stats={stats} />
      </PopoverContent>
    </Popover>
  );
}
