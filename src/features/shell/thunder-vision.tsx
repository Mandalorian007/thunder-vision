"use client";

import {
  FolderGit2,
  LoaderCircle,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  SquareTerminal,
} from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import {
  DeviceStats,
  HealthPanel,
  useStats,
  worst,
} from "@/features/devices/device-stats";
import { DevicesDialog } from "@/features/devices/devices-dialog";
import { IconButton } from "@/components/icon-button";
import { MapView } from "@/features/views/map-view";
import { Code, Notice } from "@/features/views/page-frame";
import {
  activityOf,
  openProjects,
  ProjectSidebar,
} from "@/features/projects/project-sidebar";
import { ActivityDot } from "@/components/activity-dot";
import { StatusView } from "@/features/views/status-view";
import {
  type Layout,
  type TerminalHandle,
  TerminalPanel,
} from "@/features/terminal/terminal-panel";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { UsageMeters, useUsage } from "./usage-meters";
import { UserMenu, type Viewer } from "./user-menu";
import { type View, ViewSwitch } from "@/features/views/view-switch";
import {
  type Fleet,
  projectId,
  type Session,
  sessionId,
} from "@/shared/devices";
import { notify, subscribe, usePref } from "@/lib/prefs";
import { isBusy } from "@/shared/projects";
import { MAIN_PAGE } from "@/shared/reports";
import { call } from "@/lib/call";
import { useFleet } from "./use-fleet";
import { cn, isTouch } from "@/lib/utils";

const MIN_FONT = 9;
const MAX_FONT = 22;

function readHash() {
  const raw = window.location.hash.slice(1);
  try {
    return raw ? decodeURIComponent(raw) : null;
  } catch {
    return null;
  }
}

/**
 * The project in view lives in the URL hash, so it can be linked to.
 * `undefined` on the server, which never sees it.
 */
const useHash = () =>
  useSyncExternalStore<string | null | undefined>(
    subscribe,
    readHash,
    () => undefined,
  );

function setHash(id: string) {
  history.replaceState(null, "", `#${encodeURIComponent(id)}`);
  notify();
}

/** Something remembered per project, by its id. */
function usePerProject<T>(key: string, scope: "device" | "tab") {
  const [all, setAll] = usePref<Record<string, T>>(key, {}, () => ({}), scope);
  const set = (id: string, value: T) => setAll({ ...all, [id]: value });
  return [all, set] as const;
}

const failed = (err: unknown, otherwise: string) =>
  toast.error(err instanceof Error ? err.message : otherwise);

export function ThunderVision({
  initial,
  viewer,
  reportsPort,
  release,
}: {
  initial: Fleet;
  viewer: Viewer;
  /** Where status pages and maps are served, on this same host. */
  reportsPort: number;
  release: string | null;
}) {
  const [fleet, setFleet] = useFleet(initial);
  const { devices, projects, sessions } = fleet;

  // Per tab, so two windows can show one project's page and its terminal.
  const [views, setView] = usePerProject<View>("tv:view", "tab");
  const [opens, setOpen] = usePerProject<boolean>("tv:terminal", "tab");
  const [picks, setPick] = usePerProject<string>("tv:session", "tab");
  const [layouts, setLayout] = usePerProject<Layout>("tv:layout", "device");
  // The newest status page seen per project, for the "updated" dot.
  const [seenReports, setSeen] = usePerProject<number>(
    "tv:seenReports",
    "device",
  );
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
  // Below md the sidebar is a drawer instead; "find" opens it at the search.
  const [drawer, setDrawer] = useState<"open" | "find" | null>(null);
  // Terminals stay connected once opened, so going back to one is instant.
  const [visited, setVisited] = useState<string[]>([]);
  const [managing, setManaging] = useState(false);
  const [starting, setStarting] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const terminal = useRef<TerminalHandle>(null);
  const search = useRef<HTMLInputElement>(null);
  const drawerSearch = useRef<HTMLInputElement>(null);
  const { usage, refresh, refreshing } = useUsage();

  /* ----------------------------- What's in view ---------------------------- */

  const open = openProjects(projects, sessions);
  // A link from before projects names a session, with its device or bare.
  const hash = useHash();
  const linked =
    sessions.find((s) => s.id === hash) ??
    sessions.find((s) => s.name === hash);
  // None until the hash is known: a guess would load the wrong page first.
  const project =
    hash === undefined
      ? undefined
      : (projects.find((p) => p.id === hash) ??
        projects.find((p) => p.id === linked?.project) ??
        open[0] ??
        projects.toSorted((a, b) => a.idleSeconds - b.idleSeconds)[0]);
  const active = project?.id ?? null;
  const mine = sessions.filter((s) => s.project === active);
  const session =
    (linked && mine.find((s) => s.id === linked.id)) ??
    mine.find((s) => active && s.id === picks[active]) ??
    mine[0] ??
    null;

  // Once shown, a project stays: the first one changes as sessions come and
  // go. A link to nothing known is left alone; its machine may be away.
  const unpinned = !!active && (hash === null || !!linked) && hash !== active;
  const pin = useEffectEvent(() => {
    if (!active) return;
    if (linked) setPick(active, linked.id);
    setHash(active);
  });
  useEffect(() => {
    if (!unpinned) return;
    // Next puts the address it loaded with back once it has hydrated.
    const timer = setTimeout(pin);
    return () => clearTimeout(timer);
  }, [unpinned]);

  const view: View = (active && views[active]) || "status";
  const terminalOpen = !!active && !!session && !!opens[active];
  const layout: Layout = (active && layouts[active]) || "float";
  const opened = sessions.filter(
    (s) => visited.includes(s.id) || (terminalOpen && s.id === session.id),
  );

  const reports = project?.reports;
  const reportsKey = reports && `${project.device}:${reports.dir}`;
  const newest = Math.max(
    0,
    ...(reports?.pages.map((p) => p.modifiedAt) ?? []),
  );
  const fresh = !!reportsKey && newest > (seenReports[reportsKey] ?? 0);
  // Looking at the pages is what clears their dot.
  const markSeen = useEffectEvent(() => {
    if (reportsKey) setSeen(reportsKey, newest);
  });
  useEffect(() => {
    if (view === "status" && fresh) markSeen();
  }, [view, fresh, newest]);

  const keep = (...ids: (string | null | undefined)[]) =>
    setVisited((prev) => [
      ...new Set([...prev, ...ids.filter((id) => id != null)]),
    ]);

  const select = (id: string) => {
    if (terminalOpen) keep(session.id);
    setHash(id);
    setDrawer(null);
  };

  const showSession = (s: Session) => {
    keep(session && terminalOpen ? session.id : null, s.id);
    setPick(s.project, s.id);
    setOpen(s.project, true);
    setHash(s.project);
  };

  /* -------------------------------- Changes -------------------------------- */

  /** A new session in this project, shown: an agent, or a plain shell. */
  const start = async (how: { prompt?: string; shell?: boolean } = {}) => {
    if (!project || starting) return;
    setStarting(true);
    try {
      const { device, dir } = project;
      const next = await call<Fleet & { name: string }>(
        "POST",
        "/api/sessions",
        { device, dir, ...how },
      );
      setFleet(next);
      const id = sessionId(device, next.name);
      const made = next.sessions.find((s) => s.id === id);
      if (made) showSession(made);
    } catch (err) {
      failed(err, "Couldn't start it");
    } finally {
      setStarting(false);
    }
  };

  /** A new project, shown. Its agent starts with the Terminal button. */
  const create = async (device: string, name: string) => {
    try {
      const next = await call<Fleet & { dir: string }>(
        "POST",
        "/api/projects",
        { device, name },
      );
      setFleet(next);
      select(projectId(device, next.dir));
      return true;
    } catch (err) {
      failed(err, "Couldn't create it");
      return false;
    }
  };

  const openTerminal = () => {
    if (session) showSession(session);
    else start();
  };

  const rename = async (s: Session, to: string) => {
    try {
      const next = await call<Fleet & { name?: string }>(
        "PATCH",
        "/api/sessions",
        { device: s.device, name: s.name, to },
      );
      // The pane remounts under the new name and reattaches.
      const id = sessionId(s.device, next.name ?? to);
      setPick(s.project, id);
      setHash(s.project);
      setFleet(next);
      setVisited((prev) => prev.map((v) => (v === s.id ? id : v)));
      return true;
    } catch (err) {
      failed(err, "Couldn't rename it");
      return false;
    }
  };

  const end = async (s: Session) => {
    try {
      const { device, name } = s;
      const next = await call("DELETE", "/api/sessions", { device, name });
      // Its project stays in view, on its next session if it has one.
      setHash(s.project);
      if (!next.sessions.some((o) => o.project === s.project)) {
        setOpen(s.project, false);
      }
      setFleet(next);
      setVisited((prev) => prev.filter((v) => v !== s.id));
      toast(`Ended ${name}`);
    } catch (err) {
      failed(err, "Couldn't end it");
    }
  };

  // Shown in the new order at once; the poll can't undo it, and a failure
  // puts it back. tmux keeps the order, so it's the sessions' that is saved.
  const reorder = async (order: string[]) => {
    const sorted = order.flatMap((id) =>
      sessions.filter((s) => s.project === id),
    );
    setFleet({ ...fleet, sessions: sorted });
    try {
      const ids = sorted.map((s) => s.id);
      setFleet(await call("PUT", "/api/sessions/order", { ids }));
    } catch (err) {
      setFleet(fleet);
      failed(err, "Couldn't reorder");
    }
  };

  /**
   * Makes the project's status folder and asks for a first page. A new agent
   * gets the request as its first message. A session that's already there has
   * it typed in, and pressing Send is left to you: it may be at a shell
   * prompt, or Claude mid-question.
   */
  const askForStatus = async () => {
    if (!project?.reports) return;
    const { device, dir } = project;
    const folder = project.reports.dir;
    const request = `Read ${folder}/README.md, then write a status page for this project to ${folder}/${MAIN_PAGE} and keep it up to date as you work.`;
    try {
      setFleet(await call("POST", "/api/reports", { device, dir }));
      if (!session) return await start({ prompt: request });
      showSession(session);
      await terminal.current?.type(session, request);
      toast("Typed into the terminal. Press Send when it's ready.");
    } catch (err) {
      failed(err, "Couldn't set it up");
    }
  };

  /* -------------------------------- Keyboard ------------------------------- */

  const find = () => {
    if (!matchMedia("(min-width: 48rem)").matches) return setDrawer("find");
    setCollapsed(false);
    // After the full sidebar is back, if it was a rail.
    requestAnimationFrame(() => {
      search.current?.focus();
      search.current?.select();
    });
  };
  // ⌥1–⌥9 jumps to an open project, ⌘K finds any. (Ctrl+K stays the shell's.)
  const runShortcut = (code: string) => {
    if (code === "KeyK") {
      find();
      return true;
    }
    const nth = open[Number(/^Digit([1-9])$/.exec(code)?.[1]) - 1];
    if (nth) select(nth.id);
    return !!nth;
  };
  // A status page with focus sends them here too. It is a script, so it could
  // send one while you type into it: the terminal doesn't take the keyboard
  // after one of these until you click or press a shortcut here yourself. On
  // touch it never does by itself: that would pop the on-screen keyboard.
  const fromPage = useRef(false);
  const mayFocus = () => !fromPage.current && !isTouch();
  const runPageShortcut = (code: string) => {
    fromPage.current = true;
    runShortcut(code);
  };
  const onPointer = useEffectEvent(() => {
    fromPage.current = false;
  });
  // Capture phase, so these win over the focused terminal.
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const finds = e.metaKey && !e.altKey && !e.ctrlKey && e.code === "KeyK";
    const jumps =
      e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code);
    if (!finds && !jumps) return;
    fromPage.current = false;
    if (!runShortcut(e.code)) return;
    e.preventDefault();
    e.stopPropagation();
  });
  useEffect(() => {
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey, true);
    // The drawer is hidden at md+, but its overlay would linger; close it.
    const wide = matchMedia("(min-width: 48rem)");
    const onWide = () => wide.matches && setDrawer(null);
    wide.addEventListener("change", onWide);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey, true);
      wide.removeEventListener("change", onWide);
    };
  }, []);

  /* --------------------------------- Screen -------------------------------- */

  const stats = useStats(project?.online ? project.device : null);
  // The rail has no room for the "shows up after…" hint.
  const hasUsage = !!(usage?.session || usage?.week || usage?.models?.length);
  const sidebar = {
    projects,
    sessions,
    devices,
    active,
    onSelect: select,
    onCreate: create,
    onReorder: reorder,
  };

  return (
    <div className="relative flex min-h-0 flex-1">
      {/* No width transition: every intermediate width would resize tmux. */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-sidebar-border bg-sidebar pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] text-sidebar-foreground md:block",
          collapsed
            ? "w-[calc(3.5rem+env(safe-area-inset-left))]"
            : "w-[calc(16rem+env(safe-area-inset-left))]",
        )}
      >
        <ProjectSidebar
          {...sidebar}
          collapsed={collapsed}
          onFind={find}
          searchRef={search}
          control={
            <IconButton
              side={collapsed ? "right" : "bottom"}
              label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </IconButton>
          }
          footer={
            (!collapsed || hasUsage) && (
              <UsageMeters
                usage={usage}
                collapsed={collapsed}
                onRefresh={refresh}
                refreshing={refreshing}
              />
            )
          }
        />
      </aside>

      <Sheet
        open={!!drawer}
        onOpenChange={(next) => setDrawer(next ? "open" : null)}
      >
        <SheetContent
          side="left"
          showCloseButton={false}
          aria-describedby={undefined}
          // Only asking to find something should pop the keyboard.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            if (drawer === "find") drawerSearch.current?.focus();
          }}
          onCloseAutoFocus={(e) => e.preventDefault()}
          className="gap-0 border-sidebar-border bg-sidebar p-0 pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] text-sidebar-foreground data-[side=left]:w-72 md:hidden"
        >
          <SheetTitle className="sr-only">Projects</SheetTitle>
          <ProjectSidebar
            {...sidebar}
            searchRef={drawerSearch}
            footer={
              <UsageMeters
                usage={usage}
                onRefresh={refresh}
                refreshing={refreshing}
              />
            }
          />
        </SheetContent>
      </Sheet>

      <DevicesDialog
        open={managing}
        onOpenChange={setManaging}
        fleet={fleet}
        release={release}
        onFleet={setFleet}
        onRenamed={(from, to) => {
          if (project?.device === from) setHash(projectId(to, project.dir));
        }}
        onShow={(id) => {
          const s = sessions.find((s) => s.id === id);
          if (s) showSession(s);
          setManaging(false);
        }}
      />

      <div className="@container flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-2 border-b bg-background px-1.5 pt-[env(safe-area-inset-top)] md:gap-3 md:pr-2 md:pl-4">
          <IconButton
            label="Projects"
            onClick={() => setDrawer("open")}
            className="relative md:hidden"
          >
            <Menu />
            {sessions.some((s) => s.project !== active && isBusy(s)) && (
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-bolt" />
            )}
          </IconButton>
          {/* A set width, so the switch stays put from project to project. */}
          <h1 className="min-w-0 truncate text-sm font-semibold md:w-36 md:shrink-0 @min-[60rem]:w-52">
            {project?.name}
          </h1>
          {project && (
            <ViewSwitch
              view={view}
              onView={(next) => setView(project.id, next)}
              fresh={fresh}
            />
          )}
          <div className="ml-auto flex h-11 min-w-0 items-center justify-end gap-1 md:h-12 md:gap-2">
            <div ref={setSlot} className="flex min-w-0 items-center" />
            {project && (
              <div className="hidden shrink-0 md:block">
                <DeviceStats
                  device={project.device}
                  stats={stats}
                  onCloseFocus={() => terminal.current?.focus()}
                />
              </div>
            )}
            <UserMenu
              health={
                project &&
                stats && <HealthPanel device={project.device} stats={stats} />
              }
              alert={worst(stats)}
              viewer={viewer}
              devices={devices}
              onDevices={() => setManaging(true)}
              release={release}
              fontSize={fontSize}
              onFontSize={(by) =>
                setFontSize(
                  Math.min(MAX_FONT, Math.max(MIN_FONT, fontSize + by)),
                )
              }
              showKeys={showKeys}
              onShowKeys={setShowKeys}
            />
          </div>
        </header>

        {/* On a phone the terminal covers the header too, not only this. */}
        <div className="flex min-h-0 flex-1 md:relative">
          <main
            className={cn(
              "relative flex min-w-0 flex-1 flex-col",
              // Its frame would take the pointer from a drag.
              resizing && "pointer-events-none",
            )}
          >
            {hash === undefined ? null : !project ? (
              <Notice icon={<FolderGit2 />} title="No projects here">
                <p>
                  Every folder in the root set in <Code>config.toml</Code> is a
                  project, and so is any folder a tmux session runs in.
                </p>
              </Notice>
            ) : view === "map" ? (
              <MapView
                key={active}
                project={project}
                underButton={project.online && !terminalOpen}
                port={reportsPort}
                slot={slot}
                onShortcut={runPageShortcut}
              />
            ) : (
              <StatusView
                key={active}
                project={project}
                port={reportsPort}
                slot={slot}
                onShortcut={runPageShortcut}
                onAsk={askForStatus}
              />
            )}
            {project?.online && !terminalOpen && (
              <Button
                onClick={openTerminal}
                disabled={starting}
                title={session ? undefined : "Starts an agent here"}
                className="absolute right-4 z-20 h-11 gap-2 rounded-full px-5 shadow-lg shadow-black/30 md:right-6 bottom-[calc(2.25rem+env(safe-area-inset-bottom))]"
              >
                {starting ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <SquareTerminal />
                )}
                {starting ? "Starting…" : "Terminal"}
                {activityOf(project.id, sessions) === "busy" && (
                  <ActivityDot
                    activity="busy"
                    className="absolute top-0.5 right-1.5 rounded-full ring-2 ring-background"
                  />
                )}
              </Button>
            )}
          </main>

          <TerminalPanel
            ref={terminal}
            open={terminalOpen}
            session={session}
            sessions={mine}
            opened={opened}
            layout={layout}
            onLayout={(next) => active && setLayout(active, next)}
            onResizing={setResizing}
            onClose={() => {
              keep(session?.id);
              if (active) setOpen(active, false);
            }}
            onPick={showSession}
            onStart={(shell) => start({ shell })}
            onRename={rename}
            onEnd={end}
            onFleet={setFleet}
            mayFocus={mayFocus}
            fontSize={fontSize}
            showKeys={showKeys}
          />
        </div>
      </div>
    </div>
  );
}
