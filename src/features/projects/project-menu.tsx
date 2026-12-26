"use client";

import { Ellipsis, Pencil, SquareTerminal, X } from "lucide-react";
import type { ReactNode } from "react";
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
import type { Project, Session } from "@/shared/devices";
import type { Asking } from "./project-dialogs";
import { MoveItems } from "./sortable";

export type ProjectMenuProps = {
  project: Project;
  /** What runs in it: one, unless more were started outside the page. */
  sessions: Session[];
  index: number;
  count: number;
  onMove(by: -1 | 1): void;
  onShow(session: Session): void;
  onAsk(asking: Asking): void;
};

/** An open project's menu: right-click its row, or long-press on touch. */
export function ProjectMenu({
  children,
  ...props
}: ProjectMenuProps & { children: ReactNode }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        <Items
          {...props}
          Item={ContextMenuItem}
          Separator={ContextMenuSeparator}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** The same menu behind a "…": always there on touch and the row in view. */
export function ProjectMenuButton(props: ProjectMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Options for ${props.project.name}`}
          // The row drags from anywhere else.
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-1 right-1 flex size-5 items-center justify-center rounded text-muted-foreground opacity-0 outline-none group-hover:opacity-100 group-has-aria-[current=page]:opacity-100 hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:opacity-100 pointer-coarse:static pointer-coarse:h-auto pointer-coarse:w-10 pointer-coarse:shrink-0 pointer-coarse:self-stretch pointer-coarse:opacity-100 [&_svg]:size-4"
        >
          <Ellipsis />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        <Items
          {...props}
          Item={DropdownMenuItem}
          Separator={DropdownMenuSeparator}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Items({
  Item,
  Separator,
  project,
  sessions,
  index,
  count,
  onMove,
  onShow,
  onAsk,
}: ProjectMenuProps & {
  Item: typeof ContextMenuItem | typeof DropdownMenuItem;
  Separator: typeof ContextMenuSeparator | typeof DropdownMenuSeparator;
}) {
  const several = sessions.length > 1;
  return (
    <>
      <div className="truncate px-1.5 py-1 text-xs text-muted-foreground">
        {project.name}
      </div>
      {several &&
        sessions.map((s) => (
          <Item key={s.id} className={item} onSelect={() => onShow(s)}>
            <SquareTerminal />
            <span className="truncate font-mono text-xs">{s.name}</span>
          </Item>
        ))}
      {several && <Separator />}
      <MoveItems Item={Item} index={index} count={count} onMove={onMove} />
      {count > 1 && <Separator />}
      {sessions.length === 1 && (
        <Item
          className={item}
          onSelect={() => onAsk({ to: "rename", project, sessions })}
        >
          <Pencil /> Rename session…
        </Item>
      )}
      <Item
        className={item}
        variant="destructive"
        onSelect={() => onAsk({ to: "close", project, sessions })}
      >
        <X /> Close project…
      </Item>
    </>
  );
}

const item = "pointer-coarse:py-2.5";
