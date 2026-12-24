"use client";

import {
  ChevronDown,
  ExternalLink,
  FileChartColumn,
  Map as MapIcon,
  Send,
  SquareTerminal,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
import { mapPath, reportPath } from "@/lib/reports";
import { cn } from "@/lib/utils";

export type View = "terminal" | "status" | "map";

const VIEWS = [
  { view: "terminal", label: "Terminal", Icon: SquareTerminal },
  { view: "status", label: "Status", Icon: FileChartColumn },
  { view: "map", label: "Map", Icon: MapIcon },
] as const;

/**
 * Terminal | Status | Map. The one filled control in the bar, since it decides
 * what the rest of the screen is. Words where there's room, icons on a phone.
 */
export function ViewSwitch({
  view,
  onView,
  fresh,
  icons = false,
}: {
  view: View;
  onView(view: View): void;
  /** A status page changed since it was last looked at. */
  fresh: boolean;
  icons?: boolean;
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
          aria-label={
            icons
              ? label + (v === "status" && fresh ? " (updated)" : "")
              : undefined
          }
          aria-pressed={v === view}
          onClick={() => onView(v)}
          className={cn(
            "relative flex h-6 items-center justify-center rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm pointer-coarse:h-10",
            icons
              ? "w-9"
              : "px-2 @min-[44rem]:w-20 pointer-coarse:@min-[44rem]:text-sm",
          )}
        >
          {icons ? <Icon aria-hidden className="size-4" /> : label}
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

const title = (name: string) => name.replace(/\.html?$/i, "");

/** The reports port, on whatever host this page came from. */
const originOf = (port: number) =>
  `${location.protocol}//${location.hostname}:${port}`;

/**
 * A page from the reports port. That is another origin, so whatever the page
 * runs can't reach this one; the two only exchange the few messages in
 * report-theme.ts.
 */
function PageFrame({
  src,
  port,
  title,
  onAt,
  onShortcut,
}: {
  src: string;
  port: number;
  title: string;
  /** The page loaded, and says where it is. */
  onAt?(path: string): void;
  /** An app shortcut pressed while the page had focus. */
  onShortcut(code: string): void;
}) {
  const origin = originOf(port);
  const [loaded, setLoaded] = useState(false);
  const [silent, setSilent] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const { resolvedTheme } = useTheme();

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
    // Only a path: this becomes the "own tab" link.
    if (e.data?.tv === "at" && /^\//.test(e.data.path)) {
      setLoaded(true);
      onAt?.(e.data.path);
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
    if (loaded) return;
    const id = setTimeout(() => setSilent(true), 5000);
    return () => clearTimeout(id);
  }, [loaded]);

  return (
    <>
      {silent && !loaded && (
        <p className="shrink-0 border-b bg-card px-3 py-2 text-xs text-muted-foreground">
          If this stays blank: it comes from port {port}, which needs its own
          line on the hub once:{" "}
          <Code>
            tailscale serve --bg --https={port} http://127.0.0.1:{port}
          </Code>
        </p>
      )}
      <iframe
        ref={frame}
        src={src}
        title={title}
        // No top navigation: a page can't replace the app around it.
        sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox"
        className="min-h-0 w-full flex-1 border-0"
      />
    </>
  );
}

const OwnTab = ({ href }: { href: string }) => (
  <Button
    asChild
    variant="ghost"
    size="icon"
    className="size-8 shrink-0 text-muted-foreground pointer-coarse:size-10"
  >
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label="Open in its own tab"
      title="Open in its own tab"
    >
      <ExternalLink />
    </a>
  </Button>
);

type ViewProps = {
  session: Session;
  port: number;
  /** Where its controls go: the bar, and the phone header. */
  slots: (HTMLElement | null)[];
  onShortcut(code: string): void;
};

/**
 * The project's repo as a map, drawn by Holoscape: its history on a timeline
 * and the work going on now. Made the first time it's looked at.
 */
export function MapView({ session, port, slots, onShortcut }: ViewProps) {
  const { device, name } = session;
  const [map, setMap] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // It never got an answer, as when a phone sleeps mid-request.
  const [cut, setCut] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const again = () => {
    setProblem(null);
    setCut(false);
    setAttempt(attempt + 1);
  };
  const onVisible = useEffectEvent(() => {
    if (cut && document.visibilityState === "visible") again();
  });
  useEffect(() => {
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => {
    let gone = false;
    (async () => {
      const res = await fetch("/api/maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device, name }),
      }).catch(() => null);
      if (!res) {
        if (!gone) setCut(true);
        throw new Error("The connection dropped.");
      }
      const data = await res.json().catch(() => ({}));
      if (data.error === "No such call") {
        throw new Error(`Thunder Vision on ${device} needs an update first.`);
      }
      if (!res.ok || !data.map) {
        throw new Error(data.error ?? "Thunder Vision didn't answer.");
      }
      if (!gone) setMap(data.map);
    })().catch((err) => {
      if (!gone) setProblem(err instanceof Error ? err.message : "It failed");
    });
    return () => {
      gone = true;
    };
  }, [device, name, attempt]);

  if (map === null) {
    return (
      <div className="absolute inset-0 z-10 flex items-center justify-center overflow-y-auto bg-background p-6">
        <div
          role="status"
          className="flex max-w-md flex-col items-center gap-3 text-center"
        >
          <MapIcon className="size-10 text-muted-foreground" />
          <p className="font-medium">
            {problem ? "Couldn't open the map" : "Reading the repo's history…"}
          </p>
          {problem && (
            <>
              <p className="text-sm break-words text-muted-foreground">
                {problem}
              </p>
              <Button
                variant="outline"
                onClick={again}
                className="mt-1 pointer-coarse:h-10"
              >
                Try again
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  const src = originOf(port) + mapPath(device, map);
  return (
    // Dark like the map, so it doesn't flash pale first.
    <div className="absolute inset-0 z-10 flex flex-col bg-terminal">
      {slots.map(
        (slot, i) => slot && createPortal(<OwnTab href={src} />, slot, `${i}`),
      )}
      <PageFrame
        src={src}
        port={port}
        title={`Map of ${name}`}
        onShortcut={onShortcut}
      />
    </div>
  );
}

/** A project's status pages, over its terminal. */
export function StatusView({
  session,
  port,
  slots,
  onShortcut,
  onAsk,
}: ViewProps & {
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
  const [asking, setAsking] = useState(false);
  if (!picked && pages[0]) setPicked(pages[0].name);

  const origin = originOf(port);
  const path = (name: string) =>
    reportPath(session.device, reports?.dir ?? "", name);
  const src = picked && origin + path(picked);
  const current =
    pages.find((p) => path(p.name) === at) ??
    (at ? undefined : pages.find((p) => p.name === picked));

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

  const controls = (
    <div className="flex min-w-0 items-center text-xs text-muted-foreground">
      {pages.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 max-w-24 min-w-0 shrink gap-1 px-1.5 text-xs font-normal md:max-w-36 pointer-coarse:h-10"
            >
              <span className="truncate">
                {current ? title(current.name) : "Pages"}
              </span>
              <ChevronDown className="size-3 shrink-0 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-[90vw]">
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
      )}
      {current && (
        <span
          title="Last updated"
          className="hidden min-w-[7ch] shrink-0 px-1 text-right tabular-nums @min-[44rem]:block"
        >
          {current.ageSeconds < 5
            ? "just now"
            : `${idleLabel(current.ageSeconds)} ago`}
        </span>
      )}
      <OwnTab href={at ? origin + at : src} />
    </div>
  );

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-background">
      {slots.map((slot, i) => slot && createPortal(controls, slot, `${i}`))}
      <PageFrame
        key={pick}
        src={src}
        port={port}
        title={`Status of ${session.name}`}
        onAt={setAt}
        onShortcut={onShortcut}
      />
    </div>
  );
}

const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="font-mono break-words text-foreground">{children}</code>
);
