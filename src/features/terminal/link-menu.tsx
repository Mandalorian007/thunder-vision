"use client";

import type { ILinkProviderOptions } from "@xterm/addon-web-links";
import { Check, Copy, ExternalLink } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";

/** Hover this long before the menu shows; leave this long before it hides. */
const SHOW_MS = 250;
const HIDE_MS = 350;

type Link = {
  url: string;
  /** Pointer position, relative to the pane. */
  x: number;
  y: number;
  /** The pane's size when it opened, to keep the menu inside. */
  w: number;
  h: number;
  /** Clicked or tapped open: stays until dismissed, not just hovered. */
  pinned: boolean;
};

function openUrl(url: string) {
  // The link regex only matches http(s), but don't trust that blindly.
  if (!/^https?:\/\//i.test(url)) return;
  window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Open / Copy for links in an xterm. Pass `handler` and `options` to
 * WebLinksAddon; render `menu` inside the pane (a `relative` box that also
 * holds the terminal). The default handler opens a blank window and then
 * navigates it, which browsers often block, so clicks did nothing.
 */
export function useLinkMenu(paneRef: RefObject<HTMLElement | null>) {
  const [link, setLink] = useState<Link | null>(null);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const later = useCallback((fn: () => void, ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  }, []);
  const hide = useCallback(
    () => later(() => setLink((l) => (l?.pinned ? l : null)), HIDE_MS),
    [later],
  );
  const keep = () => clearTimeout(timer.current);

  // Built once per terminal; everything they touch is a ref or a setter.
  const [addon] = useState(() => {
    const place = (e: MouseEvent, url: string, pinned: boolean) => {
      const pane = paneRef.current;
      if (!pane) return;
      const r = pane.getBoundingClientRect();
      setCopied(false);
      setLink((cur) =>
        cur?.pinned && !pinned && cur.url === url
          ? cur
          : {
              url,
              x: e.clientX - r.left,
              y: e.clientY - r.top,
              w: pane.clientWidth,
              h: pane.clientHeight,
              pinned,
            },
      );
    };
    const handler = (e: MouseEvent, url: string) => {
      clearTimeout(timer.current);
      // The usual shortcut still opens straight away.
      if (e.metaKey || e.ctrlKey) {
        setLink(null);
        openUrl(url);
        return;
      }
      place(e, url, true);
    };
    const options: ILinkProviderOptions = {
      hover: (e, url) => {
        if (matchMedia("(pointer: coarse)").matches) return;
        later(() => place(e, url, false), SHOW_MS);
      },
      leave: () => hide(),
    };
    return { handler, options };
  });

  // Dismiss on Escape or a press anywhere else.
  useEffect(() => {
    if (!link) return;
    const ac = new AbortController();
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!menuRef.current?.contains(e.target as Node)) setLink(null);
      },
      { capture: true, signal: ac.signal },
    );
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") setLink(null);
      },
      { capture: true, signal: ac.signal },
    );
    return () => ac.abort();
  }, [link]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    if (!link) return;
    if (await copyText(link.url)) {
      setCopied(true);
      later(() => setLink(null), 900);
    }
  };

  const menu = link && (
    <div
      ref={menuRef}
      className="absolute z-20 flex max-w-[min(28rem,calc(100%-1rem))] flex-col gap-1.5 rounded-lg border bg-popover p-2 text-popover-foreground shadow-md"
      style={{
        // Just under the pointer, kept inside the pane.
        left: Math.max(8, Math.min(link.x - 16, link.w - 240)),
        ...(link.y > link.h - 110
          ? { bottom: link.h - link.y + 10 }
          : { top: link.y + 14 }),
      }}
      onMouseEnter={keep}
      onMouseLeave={hide}
    >
      <p className="truncate px-1 font-mono text-xs text-muted-foreground">
        {link.url}
      </p>
      <div className="flex gap-1.5">
        <Button
          size="sm"
          className="pointer-coarse:h-10 pointer-coarse:px-4"
          onClick={() => {
            openUrl(link.url);
            setLink(null);
          }}
        >
          <ExternalLink /> Open
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="pointer-coarse:h-10 pointer-coarse:px-4"
          onClick={copy}
        >
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );

  return { handler: addon.handler, options: addon.options, menu };
}
