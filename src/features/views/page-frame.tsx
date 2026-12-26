"use client";

import { ExternalLink } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Project } from "@/shared/devices";

/** What a view of a project gets. */
export type ViewProps = {
  project: Project;
  /** Where its pages are served, on this same host. */
  port: number;
  /** Where its controls go, in the bar. */
  slot: HTMLElement | null;
  onShortcut(code: string): void;
};

/** The reports port, on whatever host this page came from. */
export const originOf = (port: number) =>
  `${location.protocol}//${location.hostname}:${port}`;

/**
 * A page from the reports port. That is another origin, so whatever the page
 * runs can't reach this one; the two only exchange the few messages in
 * report-theme.ts.
 */
export function PageFrame({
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

export const OwnTab = ({ href }: { href: string }) => (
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

/** What a view shows instead of a page: an icon, a line, and what to do. */
export function Notice({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 justify-center overflow-y-auto p-6 pb-24">
      <div
        role="status"
        className="my-auto flex w-full max-w-md flex-col items-center gap-3 text-center text-sm text-muted-foreground"
      >
        <span className="[&_svg]:size-10">{icon}</span>
        <p className="text-base font-medium text-foreground">{title}</p>
        {children}
      </div>
    </div>
  );
}

export const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="font-mono break-words text-foreground">{children}</code>
);
