"use client";

import {
  ChevronDown,
  ExternalLink,
  FileChartColumn,
  Send,
  SquareTerminal,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { IconButton } from "@/components/icon-button";
import { idleLabel } from "@/components/session-sidebar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Session } from "@/lib/devices";
import { MAIN_PAGE, reportPath, REPORTS_DIR } from "@/lib/reports";
import { cn } from "@/lib/utils";

export type View = "terminal" | "status";

const VIEWS = [
  { view: "terminal", label: "Terminal", Icon: SquareTerminal },
  { view: "status", label: "Status", Icon: FileChartColumn },
] as const;

type SwitchProps = {
  view: View;
  onView(view: View): void;
  /** A status page changed since it was last looked at. */
  fresh: boolean;
};

const FreshDot = ({ className }: { className?: string }) => (
  <span className={cn("size-1.5 rounded-full bg-bolt", className)}>
    <span className="sr-only"> (updated)</span>
  </span>
);

/** Terminal | Status, in the bar above the terminal from md up. */
export function ViewTabs({ view, onView, fresh }: SwitchProps) {
  return (
    <div role="group" aria-label="View" className="flex h-full shrink-0">
      {VIEWS.map(({ view: v, label, Icon }) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === view}
          onClick={() => onView(v)}
          className="relative flex items-center gap-1.5 px-2.5 text-xs text-muted-foreground outline-none after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full hover:text-foreground focus-visible:bg-accent aria-pressed:text-foreground aria-pressed:after:bg-primary pointer-coarse:px-3.5 pointer-coarse:text-sm"
        >
          <Icon aria-hidden className="size-3.5" />
          {label}
          {v === "status" && fresh && (
            <FreshDot className="absolute top-1.5 right-0.5" />
          )}
        </button>
      ))}
    </div>
  );
}

/** The same on a phone, where there's room for one button: the other view. */
export function ViewToggle({ view, onView, fresh }: SwitchProps) {
  const other = VIEWS.find((v) => v.view !== view)!;
  return (
    <IconButton
      label={`Show ${other.label.toLowerCase()}`}
      onClick={() => onView(other.view)}
      className="relative"
    >
      <other.Icon />
      {fresh && other.view === "status" && (
        <FreshDot className="absolute top-1.5 right-1.5" />
      )}
    </IconButton>
  );
}

const title = (name: string) => name.replace(/\.html?$/i, "");

/**
 * A project's status pages, over its terminal. They come from the reports
 * port, another origin, so whatever a page runs can't reach this one; the two
 * only exchange the few messages in report-theme.ts.
 */
export function StatusView({
  session,
  port,
  onShortcut,
  onAsk,
}: {
  session: Session;
  port: number;
  /** An app shortcut pressed while the page had focus. */
  onShortcut(code: string): void;
  /** Set the folder up and hand the agent its instructions. */
  onAsk(): Promise<void>;
}) {
  const { reports } = session;
  const pages = reports?.pages ?? [];
  // Stays on the page being read when a newer one turns up.
  const [picked, setPicked] = useState<string | null>(null);
  // Where the frame says it is: links inside it move between pages.
  const [at, setAt] = useState<string | null>(null);
  // Picking a page again goes back to it, so each pick is a new frame.
  const [pick, setPick] = useState(0);
  const [silent, setSilent] = useState(false);
  const [asking, setAsking] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const { resolvedTheme } = useTheme();
  if (!picked && pages[0]) setPicked(pages[0].name);

  const origin = `${location.protocol}//${location.hostname}:${port}`;
  const path = (name: string) =>
    reportPath(session.device, reports?.dir ?? "", name);
  const src = picked && origin + path(picked);
  const current =
    pages.find((p) => path(p.name) === at) ??
    (at ? undefined : pages.find((p) => p.name === picked));

  const sendTheme = useEffectEvent(() => {
    frame.current?.contentWindow?.postMessage(
      { tv: "scheme", scheme: resolvedTheme },
      origin,
    );
  });
  useEffect(() => sendTheme(), [resolvedTheme]);

  const onMessage = useEffectEvent((e: MessageEvent) => {
    if (e.origin !== origin || e.source !== frame.current?.contentWindow) {
      return;
    }
    if (e.data?.tv === "at" && typeof e.data.path === "string") {
      setAt(e.data.path);
      setSilent(false);
      sendTheme();
    } else if (e.data?.tv === "key" && typeof e.data.code === "string") {
      onShortcut(e.data.code);
    }
  });
  useEffect(() => {
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // A frame can't tell us it failed to load, but a page that did says so.
  useEffect(() => {
    if (!src || at) return;
    const id = setTimeout(() => setSilent(true), 5000);
    return () => clearTimeout(id);
  }, [src, at, pick]);

  if (!src) {
    return (
      <div className="absolute inset-0 z-10 flex items-center justify-center overflow-y-auto bg-background p-6">
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <FileChartColumn className="size-10 text-muted-foreground" />
          <p className="font-medium">No status pages yet</p>
          {reports ? (
            <>
              <p className="text-sm text-muted-foreground">
                Any <Code>.html</Code> file in <Code>{reports.dir}</Code> shows
                up here and updates as it changes. The folder stays out of git.
              </p>
              <Button
                disabled={asking}
                onClick={() => {
                  setAsking(true);
                  onAsk().finally(() => setAsking(false));
                }}
                className="mt-1 pointer-coarse:h-10"
              >
                <Send /> Send setup to the agent
              </Button>
              <p className="text-xs text-muted-foreground">
                Makes the folder with a README, then types the request into the
                terminal. You press Enter.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {reports === null
                ? "They belong to a project. Start a session in a project folder to have some."
                : `Thunder Vision on ${session.device} needs an update to show them.`}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-background">
      <div className="flex h-8 shrink-0 items-center gap-2 border-b px-2 text-xs text-muted-foreground pointer-coarse:h-11">
        {pages.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 min-w-0 gap-1 px-1.5 text-xs text-foreground pointer-coarse:h-10 pointer-coarse:px-2"
              >
                <span className="truncate">
                  {current ? title(current.name) : "Pages"}
                </span>
                <ChevronDown className="size-3 shrink-0 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-w-[90vw]">
              <DropdownMenuRadioGroup
                value={current?.name ?? ""}
                onValueChange={(name) => {
                  setPicked(name);
                  setAt(null);
                  setPick(pick + 1);
                }}
              >
                {pages.map((p) => (
                  <DropdownMenuRadioItem
                    key={p.name}
                    value={p.name}
                    className="pointer-coarse:min-h-10"
                  >
                    <span className="truncate">{title(p.name)}</span>
                    <span className="ml-auto pl-4 text-xs text-muted-foreground tabular-nums">
                      {idleLabel(p.ageSeconds)}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span className="truncate px-1.5 text-foreground">
            {title(current?.name ?? picked ?? MAIN_PAGE)}
          </span>
        )}
        {current && (
          <span className="shrink-0 tabular-nums">
            {current.ageSeconds < 5
              ? "updated just now"
              : `updated ${idleLabel(current.ageSeconds)} ago`}
          </span>
        )}
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="ml-auto size-7 pointer-coarse:size-10"
        >
          <a
            href={at ? origin + at : src}
            target="_blank"
            rel="noreferrer"
            aria-label="Open in its own tab"
            title="Open in its own tab"
          >
            <ExternalLink />
          </a>
        </Button>
      </div>
      {silent && (
        <p className="shrink-0 border-b bg-card px-3 py-2 text-xs text-muted-foreground">
          Blank page? {REPORTS_DIR} pages come from port {port}, which needs its
          own line on the hub once:{" "}
          <Code>
            tailscale serve --bg --https={port} http://127.0.0.1:{port}
          </Code>
        </p>
      )}
      <iframe
        key={pick}
        ref={frame}
        src={src}
        title={`Status of ${session.name}`}
        // No top navigation: a page can't replace the app around it.
        sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox"
        className="min-h-0 w-full flex-1 border-0"
      />
    </div>
  );
}

const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="font-mono break-words text-foreground">{children}</code>
);
