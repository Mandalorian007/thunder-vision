import { cn } from "@/lib/utils";

/**
 * The storm eye: an eye with a bolt for its pupil. The same shapes, in fixed
 * colors, are the browser tab's and the home screen's (`src/app/icon.svg`).
 */
export function Logo({ className }: { className?: string }) {
  const bolt = "M18.5 3.5 8 17.5h6.6L12.6 28.5 24 13.5h-6.8z";
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-6", className)}>
      <path
        className="fill-primary"
        d="M.8 16C5.5 8.6 10.5 5.2 16 5.2S26.5 8.6 31.2 16C26.5 23.4 21.5 26.8 16 26.8S5.5 23.4.8 16z"
      />
      {/* Cuts the bolt clear of the eye. */}
      <path
        className="fill-sidebar stroke-sidebar"
        strokeWidth={3.2}
        strokeLinejoin="round"
        d={bolt}
      />
      <path className="fill-bolt" d={bolt} />
    </svg>
  );
}
