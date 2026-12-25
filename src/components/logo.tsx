import { cn } from "@/lib/utils";

/**
 * A bolt breaking out of a screen. The same shapes, in fixed colors, are the browser tab's and the home screen's (`src/app/icon.svg`).
 */
export function Logo({ className }: { className?: string }) {
  const bolt = "M18.5 3.5 8 17.5h6.6L12.6 28.5 24 13.5h-6.8z";
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-6", className)}>
      <rect
        className="fill-none stroke-primary"
        strokeWidth={3}
        x={2.5}
        y={6}
        width={27}
        height={20}
        rx={5}
      />
      {/* Cuts the bolt clear of the screen. */}
      <path
        className="fill-sidebar stroke-sidebar"
        strokeWidth={4}
        strokeLinejoin="round"
        d={bolt}
      />
      <path className="fill-bolt" d={bolt} />
    </svg>
  );
}
