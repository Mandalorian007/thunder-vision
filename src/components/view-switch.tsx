import { FileChartColumn, Map as MapIcon } from "lucide-react";

export type View = "status" | "map";

const VIEWS = [
  { view: "status", label: "Status", Icon: FileChartColumn },
  { view: "map", label: "Map", Icon: MapIcon },
] as const;

/** Status | Map: what the page about the project is. Icons on a phone. */
export function ViewSwitch({
  view,
  onView,
  fresh,
}: {
  view: View;
  onView(view: View): void;
  /** A status page changed since it was last looked at. */
  fresh: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="View"
      className="flex shrink-0 rounded-lg bg-muted p-0.5"
    >
      {VIEWS.map(({ view: v, label, Icon }) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === view}
          onClick={() => onView(v)}
          className="relative flex h-7 w-10 items-center justify-center rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm md:w-16 pointer-coarse:h-10 pointer-coarse:md:text-sm"
        >
          <Icon aria-hidden className="size-4 md:hidden" />
          <span className="max-md:sr-only">{label}</span>
          {v === "status" && fresh && (
            <span className="absolute top-1 right-1 size-1.5 rounded-full bg-bolt">
              <span className="sr-only"> (updated)</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
