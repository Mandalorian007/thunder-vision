"use client";

import {
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  TerminalSquare,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { AttachButton } from "@/components/attach-button";
import {
  DeviceStats,
  HealthPanel,
  useStats,
  worst,
} from "@/components/device-stats";
import { IconButton, type TooltipSide } from "@/components/icon-button";
import { KeyBar } from "@/components/key-bar";
import { NewSessionPalette } from "@/components/new-session-palette";
import { RenameDialog } from "@/components/rename-dialog";
import {
  BUSY_SECONDS,
  type SessionAction,
  SessionSidebar,
  StatusDot,
} from "@/components/session-sidebar";
import {
  MapView,
  StatusView,
  type View,
  ViewSwitch,
} from "@/components/status-view";
import { TerminalPane, type PaneHandle } from "@/components/terminal-pane";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { UsageMeters, useUsage } from "@/components/usage-meters";
import { UserMenu, type Viewer } from "@/components/user-menu";
import { VoiceButton, VoiceCaption } from "@/components/voice-button";
import { notify, subscribe, usePref } from "@/lib/prefs";
import { MAIN_PAGE } from "@/lib/reports";
import { shellPath, uploadFile } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { type Fleet, type Session, sessionId } from "@/lib/devices";

const POLL_MS = 2000;
const MIN_FONT = 9;
const MAX_FONT = 22;

function readHash() {
  const raw = window.location.hash.slice(1);
  return raw ? decodeURIComponent(raw) : null;
}

/** The selected session lives in the URL hash, so tabs are deep-linkable. */
function useHash() {
  return useSyncExternalStore(subscribe, readHash, () => null);
}

function setHash(id: string) {
  history.replaceState(null, "", `#${encodeURIComponent(id)}`);
  notify();
}

const isTouch = () => matchMedia("(pointer: coarse)").matches;

/**
 * At most one reload per RELOAD_GAP_MS, per tab, so a server that keeps
 * restarting (a run of saves, a crash loop) can't keep the page reloading.
 * Until then the page stays up and polls; the reload happens after the gap.
 */
const RELOAD_GAP_MS = 15_000;
function reloadAllowed() {
  try {
    const last = Number(sessionStorage.getItem("tv:reloadedAt")) || 0;
    if (Date.now() - last < RELOAD_GAP_MS) return false;
    sessionStorage.setItem("tv:reloadedAt", String(Date.now()));
  } catch {}
  return true;
}

export function ThunderVision({
  initial,
  viewer,
  reportsPort,
  release,
}: {
  initial: Fleet;
  viewer: Viewer;
  /** Where status pages are served, on this same host. */
  reportsPort: number;
  release: string | null;
}) {
  const [{ sessions, devices }, setFleetState] = useState(initial);
  // Bumped on every update, so a poll that started before a create/kill
  // can't land afterwards and resurrect the old list.
  const sessionsVersion = useRef(0);
  const setFleet = useCallback((next: Fleet) => {
    sessionsVersion.current++;
    setFleetState(next);
  }, []);
  // Panes stay mounted after first visit so switching tabs is instant.
  const [visited, setVisited] = useState<string[]>([]);
  const [ctrl, setCtrl] = useState(false);
  const ctrlRef = useRef(false);
  const panes = useRef(new Map<string, PaneHandle>());
  // A file is being dragged over the terminal.
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const [phoneSlot, setPhoneSlot] = useState<HTMLElement | null>(null);
  const [dropping, setDropping] = useState(false);

  // Touch devices default to the key bar, and phones to smaller text.
  const [fontSize, setFontSize] = usePref<number>("tv:fontSize", 12, () =>
    isTouch() && innerWidth < 640 ? 11 : 12,
  );
  const [showKeys, setShowKeys] = usePref("tv:keybar", false, isTouch);
  const [collapsed, setCollapsed] = usePref(
    "tv:sidebarCollapsed",
    false,
    () => false,
  );
  // Below md the sidebar is a drawer instead.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Which rename/kill dialog is open. The target outlives `dialog` so the
  // text doesn't blank mid-animation.
  const [dialog, setDialog] = useState<SessionAction | null>(null);
  const [target, setTarget] = useState<Session | null>(null);
  // Sessions left on Status or Map, by id; the rest show the terminal. Per
  // tab, so two windows can show a session's terminal and its map.
  const [views, setViews] = usePref<Record<string, View>>(
    "tv:views",
    {},
    () => ({}),
    "tab",
  );
  // The newest status page seen per project, for the "updated" dot.
  const [seenReports, setSeenReports] = usePref<Record<string, number>>(
    "tv:seenReports",
    {},
    () => ({}),
  );
  const {
    usage,
    refresh: refreshUsage,
    refreshing: refreshingUsage,
  } = useUsage();

  // Sessions go by id (`device:name`) throughout: two devices can each have
  // a session of the same name.
  const ids = sessions.map((s) => s.id);
  const hash = useHash();
  // The session shown: the hash's (a bare name still works, as links from
  // before devices have), else the first.
  const active =
    (hash &&
      (
        sessions.find((s) => s.id === hash) ??
        sessions.find((s) => s.name === hash)
      )?.id) ||
    (ids[0] ?? null);
  const opened = sessions.filter(
    (s) => s.id === active || visited.includes(s.id),
  );

  const activeSession = sessions.find((s) => s.id === active);
  const left = active && views[active];
  const view: View = left === "status" || left === "map" ? left : "terminal";
  const project = activeSession?.reports
    ? `${activeSession.device}:${activeSession.reports.dir}`
    : null;
  const newest = Math.max(
    0,
    ...(activeSession?.reports?.pages.map((p) => p.modifiedAt) ?? []),
  );
  const fresh = !!project && newest > (seenReports[project] ?? 0);

  const setView = (next: View) => {
    if (!active) return;
    // Only sessions that still exist, so the record can't grow for ever.
    const kept = Object.entries(views).filter(
      ([id]) => id !== active && ids.includes(id),
    );
    setViews(
      Object.fromEntries(
        next !== "terminal" ? [...kept, [active, next] as const] : kept,
      ),
    );
  };

  // Looking at the Status tab is what clears its dot.
  const markSeen = useEffectEvent(() => {
    if (project) setSeenReports({ ...seenReports, [project]: newest });
  });
  useEffect(() => {
    if (view === "status" && fresh) markSeen();
  }, [view, fresh, newest]);

  const select = (id: string) => {
    setVisited((prev) => [
      ...new Set([...prev, id, ...(active ? [active] : [])]),
    ]);
    setHash(id);
  };

  // Poll tmux. New sessions appear as tabs; vanished ones drop their panes.
  // Also reloads the page after a server restart: a backgrounded tab (iOS
  // especially) misses the HMR update, and would otherwise show stale UI.
  useEffect(() => {
    let stopped = false;
    let boot: string | null = null;
    const refresh = async () => {
      const version = sessionsVersion.current;
      try {
        const res = await fetch("/api/sessions", { cache: "no-store" });
        const seen = res.headers.get("X-TV-Boot");
        if (boot && seen && seen !== boot && reloadAllowed()) {
          return location.reload();
        }
        boot ??= seen;
        const next = res.ok ? await res.json() : null;
        if (next && !stopped && version === sessionsVersion.current) {
          setFleet(next);
        }
      } catch {}
    };
    const id = setInterval(refresh, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [setFleet]);

  // ⌥1–⌥9 jumps to a tab, ⌘K opens the palette. Capture phase so they win
  // over the focused terminal. (Ctrl+K stays with the shell.)
  const runShortcut = (code: string) => {
    if (code === "KeyK") {
      setPaletteOpen(true);
      return true;
    }
    const target = sessions[Number(/^Digit([1-9])$/.exec(code)?.[1]) - 1];
    if (target) select(target.id);
    return !!target;
  };
  // A status page with focus sends them here too. It is a script, so it could
  // send one while you type into it: the terminal doesn't take the keyboard
  // after one of these until you click or press a shortcut here yourself.
  const fromPage = useRef(false);
  const mayFocus = () => !fromPage.current;
  const runPageShortcut = (code: string) => {
    fromPage.current = true;
    runShortcut(code);
  };
  const onPointer = useEffectEvent(() => {
    fromPage.current = false;
  });
  useEffect(() => {
    window.addEventListener("pointerdown", onPointer, true);
    return () => window.removeEventListener("pointerdown", onPointer, true);
  }, []);
  const onShortcut = useEffectEvent((e: KeyboardEvent) => {
    const palette = e.metaKey && !e.altKey && !e.ctrlKey && e.code === "KeyK";
    const jump =
      e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code);
    if (!palette && !jump) return;
    fromPage.current = false;
    if (!runShortcut(e.code)) return;
    e.preventDefault();
    e.stopPropagation();
  });
  useEffect(() => {
    window.addEventListener("keydown", onShortcut, true);
    return () => window.removeEventListener("keydown", onShortcut, true);
  }, []);

  // The drawer is hidden at md+, but its overlay would linger; close it.
  useEffect(() => {
    const wide = matchMedia("(min-width: 48rem)");
    const onChange = () => wide.matches && setDrawerOpen(false);
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  const focusTerminal = () => {
    // Popping the keyboard on a phone is worse than one extra tap.
    if (active && mayFocus() && !isTouch()) panes.current.get(active)?.focus();
  };

  // Back from another tab: the terminal was inert until this render.
  const onViewShown = useEffectEvent(() => {
    if (view === "terminal") focusTerminal();
  });
  useEffect(() => onViewShown(), [view]);

  const openPalette = () => {
    setDrawerOpen(false);
    setPaletteOpen(true);
  };

  const onAction = (action: SessionAction, session: Session) => {
    setDrawerOpen(false);
    setTarget(session);
    setDialog(action);
  };

  /** A change to one device's sessions; answers with the fleet afterwards. */
  const change = async (method: string, body: object) => {
    const res = await fetch("/api/sessions", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? res.statusText);
    return data as Fleet & { name?: string };
  };

  const rename = async (from: string, to: string) => {
    const s = target;
    if (!s || s.name !== from) return false;
    try {
      const data = await change("PATCH", { device: s.device, name: from, to });
      const id = sessionId(s.device, data.name ?? to);
      // The pane remounts under the new name and reattaches.
      if (s.id === active) setHash(id);
      const { [s.id]: left, ...others } = views;
      if (left) setViews({ ...others, [id]: left });
      setFleet(data);
      setVisited((prev) => prev.map((v) => (v === s.id ? id : v)));
      setDialog(null);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Couldn't rename`);
      return false;
    }
  };

  const kill = async (s: Session) => {
    try {
      const next = await change("DELETE", { device: s.device, name: s.name });
      // Land on the neighbour, like closing a browser tab.
      if (s.id === active && next.sessions.length > 0) {
        const i = Math.min(ids.indexOf(s.id), next.sessions.length - 1);
        setHash(next.sessions[Math.max(0, i)].id);
      }
      setFleet(next);
      setVisited((prev) => prev.filter((v) => v !== s.id));
      toast(`Killed ${s.name}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : `Couldn't kill ${s.name}`,
      );
    }
  };

  // Shown in the new order at once; the poll can't undo it (the version
  // bump), and a failure puts it back.
  const reorderSessions = async (order: string[]) => {
    const before = { sessions, devices };
    const byId = new Map(sessions.map((s) => [s.id, s]));
    setFleet({ devices, sessions: order.flatMap((id) => byId.get(id) ?? []) });
    try {
      const res = await fetch("/api/sessions/order", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: order }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      setFleet(data);
    } catch (err) {
      setFleet(before);
      toast.error(err instanceof Error ? err.message : `Couldn't reorder`);
    }
  };

  const register = useCallback((id: string, handle: PaneHandle | null) => {
    if (handle) panes.current.set(id, handle);
    else panes.current.delete(id);
  }, []);

  const setCtrlArmed = useCallback((armed: boolean) => {
    ctrlRef.current = armed;
    setCtrl(armed);
  }, []);

  const sendKey = (seq: string) => {
    if (!active) return;
    setCtrlArmed(false);
    panes.current.get(active)?.send(seq);
  };

  /**
   * Uploads files to the session's device and types their paths in, as
   * dragging a file into a local terminal would. Claude Code attaches an
   * image when it sees its path.
   */
  const attach = async (files: File[]) => {
    const target = sessions.find((s) => s.id === active);
    if (!target || !files.length) return;
    const abort = new AbortController();
    const total = files.reduce((n, f) => n + f.size, 0) || 1;
    const sent = files.map(() => 0);
    const what = files.length === 1 ? files[0].name : `${files.length} files`;
    const id = toast.loading(`Uploading ${what}`);
    const show = () =>
      toast.loading(
        `Uploading ${what} ${Math.round((sent.reduce((a, b) => a + b, 0) / total) * 100)}%`,
        { id, action: { label: "Cancel", onClick: () => abort.abort() } },
      );
    show();
    try {
      const paths = await Promise.all(
        files.map((f, i) =>
          uploadFile(
            target.device,
            f,
            (fraction) => {
              sent[i] = fraction * f.size;
              show();
            },
            abort.signal,
          ),
        ),
      );
      toast.dismiss(id);
      const pane = panes.current.get(target.id);
      if (!pane?.send(`${paths.map(shellPath).join(" ")} `)) {
        throw new Error(
          "Uploaded, but the terminal isn't connected, so its path wasn't typed. Try again.",
        );
      }
      if (!isTouch()) pane.focus();
    } catch (err) {
      abort.abort();
      if (err instanceof DOMException && err.name === "AbortError") {
        toast.dismiss(id);
      } else {
        toast.error(err instanceof Error ? err.message : "Upload failed", {
          id,
        });
      }
    }
  };

  // Pasting an image (a screenshot, say) into a terminal uploads it, like
  // the paperclip. Text wins when there's both, as when copying from a doc.
  const onPaste = useEffectEvent((e: ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    const inTerminal = (e.target as Element | null)?.closest?.(".xterm");
    if (!inTerminal || !files.length || e.clipboardData?.getData("text")) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    attach(files);
  });
  useEffect(() => {
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  }, []);

  /**
   * Makes the project's status folder and types a request for a first page
   * into the session. Like the mic, it leaves pressing Enter to you: the
   * session may be at a shell prompt, or Claude mid-question.
   */
  const askForStatus = async () => {
    const s = activeSession;
    if (!s?.reports) return;
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device: s.device, name: s.name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      setFleet(data);
      // Scrolled back, tmux would take the text as copy mode's keys.
      if (s.inMode) {
        const live = await fetch("/api/sessions/live", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ device: s.device, name: s.name }),
        });
        if (!live.ok) throw new Error("Couldn't get the terminal back to live");
        setFleet(await live.json());
      }
      const typed = panes.current
        .get(s.id)
        ?.send(
          `Read ${s.reports.dir}/README.md, then write a status page for this project to ${s.reports.dir}/${MAIN_PAGE} and keep it up to date as you work.`,
        );
      if (!typed) {
        throw new Error("The terminal isn't connected yet. Try again.");
      }
      setView("terminal");
      toast("Typed into the terminal. Press Enter to send it.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't set it up");
    }
  };

  /** Where a recording's text goes: the session it was started in. */
  const voiceSink = () => {
    const target = active;
    if (!target) return null;
    return (text: string) => panes.current.get(target)?.send(text);
  };

  // The slot for what goes with the view. On Terminal: talk and attach, the
  // two ways in besides typing. On Status and Map: the page's own controls,
  // which those views put there. A mic that's on stays, so it can be turned off.
  const tools = (slot: (el: HTMLElement | null) => void) =>
    activeSession && (
      // As wide in either view, so the switch beside it on a phone stays put.
      <div className="flex w-24 items-center justify-end md:w-auto md:min-w-0">
        <div
          className={cn(
            "flex shrink-0 items-center",
            view !== "terminal" && "hidden has-[[aria-pressed=true]]:flex",
          )}
        >
          <VoiceButton sink={voiceSink} />
          {view === "terminal" && <AttachButton onAttach={attach} />}
        </div>
        <div ref={slot} className="flex min-w-0 items-center empty:hidden" />
      </div>
    );

  const bumpFont = (delta: number) =>
    setFontSize(Math.min(MAX_FONT, Math.max(MIN_FONT, fontSize + delta)));

  const stats = useStats(activeSession?.device ?? null);
  const userMenu = (phone: boolean) => (
    <UserMenu
      health={
        phone &&
        activeSession &&
        stats && <HealthPanel device={activeSession.device} stats={stats} />
      }
      alert={phone ? worst(stats) : undefined}
      viewer={viewer}
      devices={devices}
      release={release}
      fontSize={fontSize}
      onFontSize={bumpFont}
      showKeys={showKeys}
      onShowKeys={setShowKeys}
    />
  );

  const controls = (side: TooltipSide, collapsible: boolean) =>
    collapsible && (
      <IconButton
        side={side}
        label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
      </IconButton>
    );

  // The rail has no room for the "shows up after…" hint.
  const hasUsage = !!(usage?.session || usage?.week || usage?.models?.length);

  const otherBusy = sessions.some(
    (s) => s.id !== active && s.idleSeconds < BUSY_SECONDS,
  );

  return (
    <div className="flex min-h-0 flex-1">
      {/* No width transition: every intermediate width would resize tmux. */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-sidebar-border bg-sidebar pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] text-sidebar-foreground md:block",
          collapsed
            ? "w-[calc(3.5rem+env(safe-area-inset-left))]"
            : "w-[calc(16rem+env(safe-area-inset-left))]",
        )}
      >
        <SessionSidebar
          sessions={sessions}
          devices={devices}
          active={active}
          onSelect={select}
          onNew={openPalette}
          onAction={onAction}
          onReorder={reorderSessions}
          collapsed={collapsed}
          controls={(side) => controls(side, true)}
          footer={
            (!collapsed || hasUsage) && (
              <UsageMeters
                usage={usage}
                collapsed={collapsed}
                onRefresh={refreshUsage}
                refreshing={refreshingUsage}
              />
            )
          }
        />
      </aside>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          aria-describedby={undefined}
          // Let the terminal take focus back, not the menu button.
          onCloseAutoFocus={(e) => e.preventDefault()}
          className="gap-0 border-sidebar-border bg-sidebar p-0 pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] text-sidebar-foreground data-[side=left]:w-72 md:hidden"
        >
          <SheetTitle className="sr-only">Sessions</SheetTitle>
          <SessionSidebar
            sessions={sessions}
            devices={devices}
            active={active}
            onSelect={(id) => {
              select(id);
              setDrawerOpen(false);
            }}
            onNew={openPalette}
            onAction={onAction}
            onReorder={reorderSessions}
            controls={(side) => controls(side, false)}
            footer={
              <UsageMeters
                usage={usage}
                onRefresh={refreshUsage}
                refreshing={refreshingUsage}
              />
            }
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b bg-background pt-[env(safe-area-inset-top)] md:hidden">
          <div className="flex h-11 items-center gap-2 px-1.5">
            <IconButton
              label="Sessions"
              onClick={() => setDrawerOpen(true)}
              className="relative"
            >
              <Menu />
              {otherBusy && (
                <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-bolt" />
              )}
            </IconButton>
            {activeSession && (
              <>
                <StatusDot
                  busy={activeSession.idleSeconds < BUSY_SECONDS}
                  selected
                />
                <span className="min-w-0 truncate font-mono text-sm">
                  {activeSession.name}
                </span>
              </>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {activeSession && (
                <ViewSwitch icons view={view} onView={setView} fresh={fresh} />
              )}
              {tools(setPhoneSlot)}
              {userMenu(true)}
            </div>
          </div>
        </header>

        <main
          className="relative flex min-h-0 flex-1 flex-col bg-terminal"
          onDragOver={(e) => {
            // Over a page, the frame would take the drop.
            if (view !== "terminal") return;
            if (!active || !e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setDropping(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropping(false);
            }
          }}
          onDrop={(e) => {
            if (!dropping) return;
            e.preventDefault();
            setDropping(false);
            attach(Array.from(e.dataTransfer.files));
          }}
        >
          {dropping && (
            <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-primary/60 bg-background/70 text-sm text-foreground">
              Drop to upload and type its path
            </div>
          )}
          <SessionBar
            session={activeSession}
            view={<ViewSwitch view={view} onView={setView} fresh={fresh} />}
            health={
              activeSession && (
                <DeviceStats
                  device={activeSession.device}
                  stats={stats}
                  onCloseFocus={focusTerminal}
                />
              )
            }
            tools={tools(setBarSlot)}
            menu={userMenu(false)}
          />
          {/* What's being heard, over the top of the terminal. */}
          <div className="relative shrink-0">
            <VoiceCaption />
          </div>
          {sessions.length === 0 ? (
            <EmptyState onNew={openPalette} />
          ) : (
            <div className="relative flex min-h-0 flex-1 flex-col">
              {/* The others cover the terminal rather than replacing it: a size
                  change would redraw the session for everyone attached. */}
              <div
                inert={view !== "terminal"}
                className="flex min-h-0 flex-1 flex-col"
              >
                {opened.map((s) => (
                  <TerminalPane
                    key={s.id}
                    id={s.id}
                    device={s.device}
                    session={s.name}
                    active={s.id === active}
                    fontSize={fontSize}
                    ctrlRef={ctrlRef}
                    onCtrlConsumed={() => setCtrlArmed(false)}
                    register={register}
                    mayFocus={mayFocus}
                    inMode={s.inMode}
                    onFleet={setFleet}
                  />
                ))}
                {showKeys && active && (
                  <KeyBar
                    ctrl={ctrl}
                    onToggleCtrl={() => setCtrlArmed(!ctrl)}
                    onKey={sendKey}
                  />
                )}
              </div>
              {activeSession && view === "status" && (
                <StatusView
                  key={`${active} ${project}`}
                  session={activeSession}
                  port={reportsPort}
                  slots={[barSlot, phoneSlot]}
                  onShortcut={runPageShortcut}
                  onAsk={askForStatus}
                />
              )}
              {activeSession && view === "map" && (
                <MapView
                  key={`${active} ${project}`}
                  session={activeSession}
                  port={reportsPort}
                  slots={[barSlot, phoneSlot]}
                  onShortcut={runPageShortcut}
                />
              )}
            </div>
          )}
        </main>
      </div>

      <NewSessionPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        sessions={sessions}
        devices={devices}
        defaultDevice={activeSession?.device ?? null}
        onSwitch={select}
        onCreated={(id, next) => {
          setFleet(next);
          // A killed session may have had this name; start on the terminal.
          setViews(
            Object.fromEntries(Object.entries(views).filter(([v]) => v !== id)),
          );
          select(id);
        }}
        onCloseFocus={focusTerminal}
      />

      <RenameDialog
        name={target?.name ?? null}
        open={dialog === "rename"}
        onOpenChange={(open) => !open && setDialog(null)}
        onRename={rename}
        onCloseFocus={focusTerminal}
      />

      <AlertDialog
        open={dialog === "kill"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <AlertDialogContent
          size="sm"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            focusTerminal();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              Kill <span className="font-mono">{target?.name}</span>?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This ends the tmux session
              {devices.length > 1 && target && <> on {target.device}</>} and
              everything running in it, Claude included. It can&apos;t be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="pointer-coarse:h-10">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="pointer-coarse:h-10"
              onClick={() => target && kill(target)}
            >
              Kill session
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * The bar from md up: where you are, which view, and tools. The name's column
 * has a set width until there's room to center the switch, so the switch stays
 * put when the view or the session changes. A phone has the header instead.
 */
function SessionBar({
  session,
  view,
  health,
  tools,
  menu,
}: {
  session?: Session;
  view: React.ReactNode;
  health: React.ReactNode;
  tools: React.ReactNode;
  menu: React.ReactNode;
}) {
  return (
    <div className="@container hidden shrink-0 border-b bg-background md:block">
      <div className="grid h-10 grid-cols-[minmax(0,5rem)_auto_minmax(0,1fr)] items-center gap-2 pr-2 pl-3 @min-[44rem]:gap-3 @min-[44rem]:grid-cols-[minmax(0,9rem)_auto_minmax(0,1fr)] @min-[60rem]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] pointer-coarse:h-12">
        <span className="truncate font-mono text-xs text-foreground/80">
          {session?.name}
        </span>
        {session ? view : <span />}
        <div className="flex min-w-0 items-center justify-end gap-1 @min-[44rem]:gap-2">
          {health}
          {tools}
          {menu}
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onNew }: { onNew(): void }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <TerminalSquare className="size-10 text-muted-foreground" />
        <p className="font-medium text-foreground">No tmux sessions</p>
        <p className="text-sm text-muted-foreground">
          Start one in a folder under ~/repos, or run{" "}
          <code className="font-mono text-foreground">tmux new -s name</code>{" "}
          anywhere and it shows up here as a tab.
        </p>
        <Button onClick={onNew} className="mt-1 pointer-coarse:h-10">
          <Plus /> New session
          <Kbd className="ml-1 pointer-coarse:hidden">⌘K</Kbd>
        </Button>
      </div>
    </div>
  );
}
