"use client";

import {
  Ellipsis,
  GitBranch,
  Laptop,
  Monitor,
  Pencil,
  Plus,
  Skull,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { IconButton, type TooltipSide } from "@/components/icon-button";
import {
  Grip,
  MoveItems,
  moved,
  type RefCallback,
  SortableList,
  useSortableRow,
} from "@/components/sortable";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Device, Session } from "@/lib/devices";

/** Output in the last few seconds usually means Claude is mid-turn. */
export const BUSY_SECONDS = 5;

/** "now", "40s", "3m", "2h", "5d". */
export function idleLabel(seconds: number) {
  if (seconds < BUSY_SECONDS) return "now";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86_400)}d`;
}

/** "thunder-vision" → "tv", "thunder" → "th": rail labels. */
function abbrev(name: string) {
  const parts = name.split(/[-_.\s]+/).filter(Boolean);
  return parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
}

/**
 * Under the name: the repo, unless the name already says it, and the branch.
 * Outside git that leaves the folder's name.
 */
function Where({ session: s, device }: { session: Session; device?: Device }) {
  const repo = s.repo !== s.name || !s.branch ? s.repo : null;
  return (
    <span className="flex min-w-0 items-center gap-1 text-[11px] leading-4 text-muted-foreground">
      {repo && <span className="max-w-[60%] shrink-0 truncate">{repo}</span>}
      {repo && s.branch && <span aria-hidden>·</span>}
      {s.branch && (
        <>
          <GitBranch aria-hidden className="size-3 shrink-0 opacity-70" />
          <span className="truncate">{s.branch}</span>
        </>
      )}
      {device && <DeviceMark device={device} className="ml-auto pl-1" />}
    </span>
  );
}

/** Which machine: a laptop or a desktop, and its name. */
function DeviceMark({
  device,
  className,
}: {
  device: Device;
  className?: string;
}) {
  const Icon = device.laptop ? Laptop : Monitor;
  return (
    <span
      title={`On ${device.id}`}
      className={cn(
        "inline-flex max-w-[45%] shrink-0 items-center gap-1 opacity-80",
        className,
      )}
    >
      <Icon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{device.id}</span>
    </span>
  );
}

export function StatusDot({
  busy,
  selected,
}: {
  busy: boolean;
  selected: boolean;
}) {
  return (
    <span className="relative flex size-2 shrink-0">
      {busy && (
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-bolt opacity-75" />
      )}
      <span
        className={cn(
          "relative inline-flex size-2 rounded-full",
          busy ? "bg-bolt" : selected ? "bg-primary" : "bg-muted-foreground/40",
        )}
      />
    </span>
  );
}

type Props = {
  sessions: Session[];
  /** Every device; each row says which one it's on. */
  devices: Device[];
  /** The id of the session in view. */
  active: string | null;
  onSelect(id: string): void;
  onNew(): void;
  /** Opens the rename or kill dialog; nothing changes yet. */
  onAction: OnAction;
  /** Every session's id, in the order dragged to. */
  onReorder(ids: string[]): void;
  /** Icon rail instead of the full list. */
  collapsed?: boolean;
  /** Header buttons: a row beside the title, or a column when collapsed. */
  controls(side: TooltipSide): ReactNode;
  /** Pinned below the tabs (plan usage). */
  footer?: ReactNode;
};

export function SessionSidebar({
  sessions,
  devices,
  active,
  onSelect,
  onNew,
  onAction,
  onReorder,
  collapsed = false,
  controls,
  footer,
}: Props) {
  const ids = sessions.map((s) => s.id);
  const onMove = (id: string, by: -1 | 1) => {
    const next = moved(ids, id, by);
    if (next) onReorder(next);
  };
  const byId = new Map(devices.map((d) => [d.id, d]));
  const away = devices.filter((d) => !d.online);
  const zap = (
    <Zap className="size-5 shrink-0 fill-bolt text-bolt drop-shadow-[0_0_6px_var(--bolt)]" />
  );
  const tabs = (
    <nav
      role="tablist"
      aria-label="tmux sessions"
      aria-orientation="vertical"
      className={cn(
        "flex flex-col gap-px px-2 pb-1",
        collapsed && "items-center gap-1",
      )}
    >
      <SortableList ids={ids} onReorder={onReorder}>
        {sessions.map((s, i) => {
          const tab = {
            session: s,
            device: byId.get(s.device),
            index: i,
            selected: s.id === active,
            onSelect,
          };
          const move = {
            count: sessions.length,
            onMove: (by: -1 | 1) => onMove(s.id, by),
          };
          return (
            <SessionMenu
              key={s.id}
              session={s}
              index={i}
              onAction={onAction}
              {...move}
            >
              {collapsed ? (
                <RailTab {...tab} />
              ) : (
                <SessionTab {...tab} {...move} onAction={onAction} />
              )}
            </SessionMenu>
          );
        })}
      </SortableList>
      {collapsed && (
        <IconButton
          label="New session  ⌘K"
          side="right"
          onClick={onNew}
          className="size-10 shrink-0 border border-dashed border-sidebar-border"
        >
          <Plus />
        </IconButton>
      )}
    </nav>
  );
  return (
    <div className="flex h-full flex-col">
      {collapsed ? (
        <div className="flex shrink-0 flex-col items-center gap-1 pt-3.5 pb-2">
          <div className="mb-1.5">{zap}</div>
          {controls("right")}
        </div>
      ) : (
        <div className="flex h-12 shrink-0 items-center gap-2 pr-2 pl-4">
          {zap}
          <span className="text-sm font-semibold tracking-tight">
            Thunder Vision
          </span>
          <div className="ml-auto flex items-center gap-0.5">
            {controls("bottom")}
          </div>
        </div>
      )}

      <div
        className={cn(
          "min-h-0 flex-1 overscroll-contain overflow-y-auto [scrollbar-width:thin]",
          collapsed && "pb-2",
        )}
      >
        {!collapsed && (
          <div className="sticky top-0 z-10 flex items-center bg-sidebar pr-2 pl-3">
            <h2 className="flex h-7 min-w-0 flex-1 items-center text-[11px] font-medium tracking-wider text-muted-foreground uppercase pointer-coarse:h-10">
              Sessions
            </h2>
            <IconButton
              label="New session  ⌘K"
              onClick={onNew}
              className="size-7"
            >
              <Plus />
            </IconButton>
          </div>
        )}
        {tabs}
        {away.map((d) => (
          <AwayDevice key={d.id} device={d} collapsed={collapsed} />
        ))}
      </div>

      {footer && (
        <div className="flex shrink-0 justify-center border-t border-sidebar-border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {footer}
        </div>
      )}
    </div>
  );
}

export type SessionAction = "rename" | "kill";
type OnAction = (action: SessionAction, session: Session) => void;

/** A device that didn't answer: its sessions are still there, out of reach. */
function AwayDevice({
  device: d,
  collapsed,
}: {
  device: Device;
  collapsed: boolean;
}) {
  const Icon = d.laptop ? Laptop : Monitor;
  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            aria-label={`${d.id}: ${d.problem}`}
            className="mx-auto flex size-10 items-center justify-center text-muted-foreground/50"
          >
            <Icon className="size-4" />
          </div>
        </TooltipTrigger>
        <TooltipContent side="right" className="text-xs">
          {d.id}: {d.problem}
        </TooltipContent>
      </Tooltip>
    );
  }
  return (
    <div className="flex items-center gap-2 px-5 py-1.5 text-[11px] text-muted-foreground/70">
      <Icon aria-hidden className="size-3 shrink-0" />
      <span className="truncate font-mono">{d.id}</span>
      <span className="ml-auto shrink-0">{d.problem}</span>
    </div>
  );
}

/** Right-click, or long-press on touch. iOS's own callout would win otherwise. */
function SessionMenu({
  session,
  index,
  count,
  onAction,
  onMove,
  children,
}: {
  session: Session;
  index: number;
  count: number;
  onAction: OnAction;
  onMove(by: -1 | 1): void;
  children: ReactNode;
}) {
  const { name } = session;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-44">
        <div className="truncate px-1.5 py-1 font-mono text-xs text-muted-foreground">
          {name}
        </div>
        <ContextMenuItem
          onSelect={() => onAction("rename", session)}
          className="pointer-coarse:py-2.5"
        >
          <Pencil /> Rename…
        </ContextMenuItem>
        <MoveItems
          Item={ContextMenuItem}
          index={index}
          count={count}
          onMove={onMove}
        />
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          onSelect={() => onAction("kill", session)}
          className="pointer-coarse:py-2.5"
        >
          <Skull /> Kill session…
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

type TabProps = {
  session: Session;
  /** The machine the session is on. */
  device?: Device;
  index: number;
  selected: boolean;
  onSelect(id: string): void;
  // From ContextMenuTrigger, which hands its handlers to the row.
  ref?: RefCallback;
  style?: CSSProperties;
};

function SessionTab({
  session: s,
  device,
  index,
  count,
  selected,
  onSelect,
  onAction,
  onMove,
  ref,
  style,
  ...menuProps
}: TabProps & {
  count: number;
  onAction: OnAction;
  onMove(by: -1 | 1): void;
}) {
  const busy = s.idleSeconds < BUSY_SECONDS;
  const { row, grip } = useSortableRow(s.id, ref);
  return (
    // menuProps: ContextMenuTrigger's handlers land on this row.
    <div
      {...menuProps}
      {...row}
      style={{ ...style, ...row.style }}
      className={cn(
        "group relative flex w-full items-center rounded-md transition-colors select-none [-webkit-touch-callout:none] data-dragging:z-20 data-dragging:bg-sidebar-accent data-dragging:shadow-md",
        selected
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
      )}
    >
      <Grip {...grip} className="-mr-2" />
      {selected && (
        <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary" />
      )}
      <button
        role="tab"
        aria-selected={selected}
        onClick={() => onSelect(s.id)}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md py-1 pr-2.5 pl-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:py-2 pointer-coarse:pr-1"
      >
        <StatusDot busy={busy} selected={selected} />
        <span className="min-w-0 flex-1">
          <span className="flex h-5 items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-mono text-[13px]">
              {s.name}
            </span>
            <span
              className={cn(
                "shrink-0 text-[11px] tabular-nums",
                busy ? "text-bolt" : "text-muted-foreground",
                index < 9 && "group-hover:hidden",
              )}
            >
              {idleLabel(s.idleSeconds)}
            </span>
            {index < 9 && (
              <Kbd className="hidden group-hover:inline-flex">⌥{index + 1}</Kbd>
            )}
          </span>
          {/* The machine ends this line, under the time. */}
          <Where session={s} device={device} />
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            aria-label={`Actions for ${s.name}`}
            // Its menu opens on press; don't start a drag from it too.
            onMouseDown={(e) => e.stopPropagation()}
            // With a mouse it takes no room until the row is hovered (or it has
            // focus, or its menu is open), so the times line up with the +
            // above; always there on touch, where hover isn't.
            className="flex h-6 w-0 shrink-0 items-center justify-center overflow-hidden rounded-md text-muted-foreground opacity-0 outline-none group-hover:mr-1 group-hover:w-6 group-hover:opacity-100 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:mr-1 focus-visible:w-6 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:mr-1 data-[state=open]:w-6 data-[state=open]:opacity-100 pointer-coarse:mr-1 pointer-coarse:size-9 pointer-coarse:opacity-100 [&_svg]:size-4"
          >
            <Ellipsis />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem
            onSelect={() => onAction("rename", s)}
            className="pointer-coarse:py-2.5"
          >
            <Pencil /> Rename…
          </DropdownMenuItem>
          <MoveItems
            Item={DropdownMenuItem}
            index={index}
            count={count}
            onMove={onMove}
          />
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => onAction("kill", s)}
            className="pointer-coarse:py-2.5"
          >
            <Skull /> Kill session…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Drags with a mouse; on touch, Move up / down in its long-press menu. */
function RailTab({
  session: s,
  device,
  index,
  selected,
  onSelect,
  ref,
  style,
  ...menuProps
}: TabProps) {
  const busy = s.idleSeconds < BUSY_SECONDS;
  const { row } = useSortableRow(s.id, ref);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          {...menuProps}
          {...row}
          style={{ ...style, ...row.style }}
          role="tab"
          aria-selected={selected}
          aria-label={s.name}
          onClick={() => onSelect(s.id)}
          className={cn(
            "relative flex size-10 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold uppercase transition-colors select-none [-webkit-touch-callout:none] data-dragging:z-20 data-dragging:bg-sidebar-accent data-dragging:shadow-md",
            selected
              ? "bg-sidebar-accent text-sidebar-accent-foreground ring-1 ring-primary/50"
              : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
          )}
        >
          {abbrev(s.name)}
          <span className="absolute top-1 right-1">
            <StatusDot busy={busy} selected={selected} />
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" className="font-mono text-xs">
        <div className="space-y-0.5">
          <div className="font-semibold">{s.name}</div>
          <div className="opacity-70">
            {s.repo}
            {s.branch && ` · ${s.branch}`}
          </div>
          {device && <div className="opacity-70">on {device.id}</div>}
          <div className="opacity-70">
            {busy ? "active now" : `idle ${idleLabel(s.idleSeconds)}`} ·{" "}
            {s.windows} window{s.windows === 1 ? "" : "s"}
          </div>
          {index < 9 && (
            <div className="pt-1 opacity-70">
              <Kbd>⌥{index + 1}</Kbd>
            </div>
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
