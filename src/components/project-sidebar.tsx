"use client";

import { GitBranch, Laptop, Monitor, Search } from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";
import { IconButton } from "@/components/icon-button";
import { Logo } from "@/components/logo";
import {
  Grip,
  MoveItems,
  moved,
  type RefCallback,
  SortableList,
  useSortableRow,
} from "@/components/sortable";
import { type Activity, StatusDot } from "@/components/status-dot";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Device, Project, Session } from "@/lib/devices";
import { findProjects, idleLabel, isBusy } from "@/lib/projects";
import { cn } from "@/lib/utils";

/** A project untouched for longer is found by name instead of listed. */
const RECENT_SECONDS = 7 * 86_400;
/** As many matches as anyone reads. */
const MATCHES = 20;

/** "thunder-vision" → "tv", "thunder" → "th": rail labels. */
function abbrev(name: string) {
  const parts = name.split(/[-_.\s]+/).filter(Boolean);
  return parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
}

/** The projects with something running, in the order they were dragged to. */
export function openProjects(projects: Project[], sessions: Session[]) {
  const ids = new Set(sessions.map((s) => s.project));
  return [...ids].flatMap((id) => projects.find((p) => p.id === id) ?? []);
}

export function activityOf(project: string, sessions: Session[]): Activity {
  const mine = sessions.filter((s) => s.project === project);
  return mine.some(isBusy) ? "busy" : mine.length ? "quiet" : "none";
}

type Props = {
  projects: Project[];
  sessions: Session[];
  devices: Device[];
  /** The id of the project in view. */
  active: string | null;
  onSelect(id: string): void;
  /** The open projects' ids, in the order dragged to. */
  onReorder(ids: string[]): void;
  /** Icon rail instead of the full list. */
  collapsed?: boolean;
  /** The rail's way to the search box: expands the sidebar. */
  onFind?(): void;
  searchRef?: React.Ref<HTMLInputElement>;
  /** The collapse button. */
  control?: ReactNode;
  /** Pinned below the list (plan usage). */
  footer?: ReactNode;
};

export function ProjectSidebar({
  projects,
  sessions,
  devices,
  active,
  onSelect,
  onReorder,
  collapsed = false,
  onFind,
  searchRef,
  control,
  footer,
}: Props) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const byId = new Map(devices.map((d) => [d.id, d]));

  const open = openProjects(projects, sessions);
  const ids = open.map((p) => p.id);
  const recent = projects
    .filter(
      (p) =>
        !ids.includes(p.id) &&
        (p.idleSeconds < RECENT_SECONDS || p.id === active),
    )
    .sort((a, b) => a.idleSeconds - b.idleSeconds);
  const found = findProjects(projects, query).slice(0, MATCHES);
  const at = Math.min(cursor, found.length - 1);

  const pick = (id: string) => {
    setQuery("");
    onSelect(id);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      // The first clears it; the next is the drawer's, to close.
      if (query) e.stopPropagation();
      setQuery("");
      e.currentTarget.blur();
    } else if (e.key === "Enter" && found[at]) {
      e.currentTarget.blur();
      pick(found[at].id);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = at + (e.key === "ArrowDown" ? 1 : -1);
      setCursor(Math.max(0, Math.min(found.length - 1, next)));
    }
  };

  const row = (p: Project) => ({
    project: p,
    device: byId.get(p.device),
    activity: activityOf(p.id, sessions),
    selected: p.id === active,
    onSelect: pick,
  });
  const openRows = (
    <SortableList ids={ids} onReorder={onReorder}>
      {open.map((p, i) => (
        <MoveMenu
          key={p.id}
          name={p.name}
          index={i}
          count={open.length}
          onMove={(by) => {
            const next = moved(ids, p.id, by);
            if (next) onReorder(next);
          }}
        >
          {collapsed ? (
            <RailRow {...row(p)} index={i} />
          ) : (
            <OpenRow {...row(p)} index={i} />
          )}
        </MoveMenu>
      ))}
    </SortableList>
  );

  if (collapsed) {
    const selected = recent.find((p) => p.id === active);
    return (
      <div className="flex h-full flex-col items-center">
        <Logo className="mt-3 mb-2 size-7 shrink-0" />
        {control}
        <IconButton label="Find a project  ⌘K" side="right" onClick={onFind!}>
          <Search />
        </IconButton>
        <nav
          aria-label="Projects"
          className="mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto overscroll-contain py-1 [scrollbar-width:none]"
        >
          {openRows}
          {selected && <RailButton {...row(selected)} />}
        </nav>
        {footer && <Footer>{footer}</Footer>}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 pr-2 pl-3.5">
        <Logo className="shrink-0" />
        <span className="text-sm font-semibold tracking-tight">
          Thunder Vision
        </span>
        <div className="ml-auto">{control}</div>
      </div>

      <div className="shrink-0 px-2 pb-2">
        <Heading>Projects</Heading>
        <div className="group/find relative">
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={`Find any of ${projects.length}`}
            aria-label="Find a project"
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            className="h-8 text-sm md:text-[13px] pointer-coarse:h-10 pointer-coarse:text-base"
          />
          <Kbd className="pointer-events-none absolute inset-y-0 right-1.5 my-auto group-focus-within/find:hidden pointer-coarse:hidden">
            ⌘K
          </Kbd>
        </div>
      </div>

      <nav
        aria-label="Projects"
        className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto overscroll-contain px-2 pb-2 [scrollbar-width:thin]"
      >
        {query.trim() ? (
          <>
            {found.map((p, i) => (
              <Row key={p.id} {...row(p)} highlighted={i === at} />
            ))}
            {!found.length && (
              <p className="px-2 py-3 text-xs text-muted-foreground">
                No project called that.
              </p>
            )}
          </>
        ) : (
          <>
            {openRows}
            {recent.length > 0 && (
              <>
                {open.length > 0 && (
                  <Heading className="mt-3">Also this week</Heading>
                )}
                {recent.map((p) => (
                  <Row key={p.id} {...row(p)} />
                ))}
              </>
            )}
            {devices
              .filter((d) => !d.online)
              .map((d) => (
                <AwayDevice key={d.id} device={d} />
              ))}
          </>
        )}
      </nav>
      {footer && <Footer>{footer}</Footer>}
    </div>
  );
}

const Heading = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <h2
    className={cn(
      "flex h-7 shrink-0 items-center px-2 text-[11px] font-medium tracking-wider text-muted-foreground uppercase",
      className,
    )}
  >
    {children}
  </h2>
);

const Footer = ({ children }: { children: ReactNode }) => (
  <div className="flex w-full shrink-0 justify-center border-t border-sidebar-border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
    {children}
  </div>
);

/** A device that didn't answer: its projects are still there, out of reach. */
function AwayDevice({ device: d }: { device: Device }) {
  const Icon = d.laptop ? Laptop : Monitor;
  return (
    <div className="flex items-center gap-2 px-2 py-2 text-[11px] text-muted-foreground">
      <Icon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{d.id}</span>
      <span className="ml-auto shrink-0">{d.problem}</span>
    </div>
  );
}

/** Right-click, or long-press on touch, to reorder without dragging. */
function MoveMenu({
  name,
  index,
  count,
  onMove,
  children,
}: {
  name: string;
  index: number;
  count: number;
  onMove(by: -1 | 1): void;
  children: ReactNode;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={count < 2}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-44">
        <div className="truncate px-1.5 py-1 text-xs text-muted-foreground">
          {name}
        </div>
        <MoveItems
          Item={ContextMenuItem}
          index={index}
          count={count}
          onMove={onMove}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

type RowProps = {
  project: Project;
  /** The machine it's on. */
  device?: Device;
  activity: Activity;
  selected: boolean;
  onSelect(id: string): void;
};

/** What ContextMenuTrigger and TooltipTrigger hand their child. */
type TriggerProps = { ref?: RefCallback; style?: CSSProperties };

function Row({
  project: p,
  device,
  activity,
  selected,
  highlighted = false,
  onSelect,
  shortcut,
  grip,
  ref,
  ...props
}: RowProps &
  TriggerProps & {
    /** Where the arrow keys are, among search results. */
    highlighted?: boolean;
    shortcut?: number;
    grip?: ReactNode;
  }) {
  const Icon = device?.laptop ? Laptop : Monitor;
  return (
    // props: the handlers of a drag and a context menu.
    <div
      ref={ref}
      {...props}
      className={cn(
        "group relative flex w-full shrink-0 items-center rounded-md select-none [-webkit-touch-callout:none] data-dragging:z-20 data-dragging:bg-sidebar-accent data-dragging:shadow-md",
        selected
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground/85 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
        highlighted && "ring-2 ring-ring/60 ring-inset",
        !p.online && "opacity-55",
      )}
    >
      {grip}
      <button
        type="button"
        aria-current={selected ? "page" : undefined}
        onClick={() => onSelect(p.id)}
        className="flex min-w-0 flex-1 items-start gap-2 rounded-md px-2 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:py-2"
      >
        <StatusDot activity={activity} className="mt-1.5" />
        <span className="min-w-0 flex-1">
          <span className="flex h-5 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
              {p.name}
            </span>
            {shortcut && (
              <Kbd className="hidden group-hover:inline-flex pointer-coarse:hidden!">
                ⌥{shortcut}
              </Kbd>
            )}
            {p.crew.length > 0 && (
              <span
                title={`${p.crew.length} working in its worktrees`}
                className={cn(
                  "min-w-5 rounded-full bg-bolt/20 px-1.5 text-center text-[11px] leading-4 font-semibold text-warn tabular-nums",
                  shortcut && "pointer-fine:group-hover:hidden",
                )}
              >
                {p.crew.length}
              </span>
            )}
          </span>
          <span className="flex min-w-0 items-center gap-1 text-[11px] leading-4 text-muted-foreground">
            {p.branch && (
              <>
                <GitBranch aria-hidden className="size-3 shrink-0 opacity-70" />
                <span className="truncate">{p.branch}</span>
              </>
            )}
            <span
              title={`On ${p.device}`}
              className="ml-auto inline-flex max-w-[45%] shrink-0 items-center gap-1 pl-1 opacity-80"
            >
              <Icon aria-hidden className="size-3 shrink-0" />
              <span className="truncate">{p.device}</span>
            </span>
          </span>
        </span>
      </button>
    </div>
  );
}

/** A project with something running: drags, and has a number to jump to. */
function OpenRow({
  index,
  ref,
  style,
  ...props
}: RowProps & TriggerProps & { index: number }) {
  const { row, grip } = useSortableRow(props.project.id, ref);
  return (
    <Row
      {...props}
      {...row}
      style={{ ...style, ...row.style }}
      shortcut={index < 9 ? index + 1 : undefined}
      grip={<Grip {...grip} className="-mr-2" />}
    />
  );
}

/** Drags with a mouse; on touch, Move up / down in its long-press menu. */
function RailRow({
  index,
  ref,
  style,
  ...props
}: RowProps & TriggerProps & { index: number }) {
  const { row } = useSortableRow(props.project.id, ref);
  return (
    <RailButton
      {...props}
      {...row}
      style={{ ...style, ...row.style }}
      shortcut={index < 9 ? index + 1 : undefined}
    />
  );
}

function RailButton({
  project: p,
  device,
  activity,
  selected,
  onSelect,
  shortcut,
  ref,
  ...props
}: RowProps & TriggerProps & { shortcut?: number }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          ref={ref}
          {...props}
          type="button"
          aria-current={selected ? "page" : undefined}
          aria-label={p.name}
          onClick={() => onSelect(p.id)}
          className={cn(
            "relative flex size-10 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold uppercase outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring/50 data-dragging:z-20 data-dragging:bg-sidebar-accent data-dragging:shadow-md",
            selected
              ? "bg-sidebar-accent text-sidebar-accent-foreground ring-1 ring-primary/50"
              : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
          )}
        >
          {abbrev(p.name)}
          <StatusDot activity={activity} className="absolute top-1 right-1" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" className="flex-col items-start text-xs">
        <div className="font-semibold">{p.name}</div>
        <div className="opacity-70">
          {[p.branch, device && `on ${device.id}`].filter(Boolean).join(" · ")}
        </div>
        <div className="opacity-70">
          {activity === "busy"
            ? "active now"
            : `touched ${idleLabel(p.idleSeconds)} ago`}
          {p.crew.length > 0 && ` · ${p.crew.length} working`}
        </div>
        {shortcut && <Kbd>⌥{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  );
}
