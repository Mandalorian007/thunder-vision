import { cn } from "@/lib/utils";

/** Output right now, something running but quiet, or nothing running. */
export type Activity = "busy" | "quiet" | "none";

export function ActivityDot({
  activity,
  className,
}: {
  activity: Activity;
  className?: string;
}) {
  return (
    <span className={cn("relative flex size-2 shrink-0", className)}>
      {activity === "busy" && (
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-bolt opacity-75" />
      )}
      <span
        className={cn(
          "relative inline-flex size-2 rounded-full",
          activity === "busy" && "bg-bolt",
          activity === "quiet" && "bg-primary/70",
          activity === "none" && "border border-muted-foreground/50",
        )}
      />
    </span>
  );
}
