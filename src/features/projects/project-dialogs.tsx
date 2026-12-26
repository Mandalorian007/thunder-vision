"use client";

import { useState } from "react";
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
import type { Project, Session } from "@/shared/devices";
import { isBusy } from "@/shared/projects";
import { RenameDialog } from "./rename-dialog";

/** What a project's menu asked for, and the sessions it had at the time. */
export type Asking = {
  to: "rename" | "close";
  project: Project;
  sessions: Session[];
};

export function ProjectDialogs({
  asking,
  onDone,
  onRename,
  onClose,
}: {
  asking: Asking | null;
  onDone(): void;
  onRename(session: Session, to: string): Promise<boolean>;
  onClose(project: Project, sessions: Session[]): void;
}) {
  // Outlives `asking` so the text doesn't blank mid-animation.
  const [last, setLast] = useState(asking);
  if (asking && asking !== last) setLast(asking);
  const session = last?.sessions[0];

  return (
    <>
      <RenameDialog
        name={session?.name ?? null}
        open={asking?.to === "rename"}
        onOpenChange={(open) => !open && onDone()}
        onRename={async (_, to) => {
          const done = !!session && (await onRename(session, to));
          if (done) onDone();
          return done;
        }}
      />
      <AlertDialog
        open={asking?.to === "close"}
        onOpenChange={(open) => !open && onDone()}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Close {last?.project.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {last && <Ending {...last} />}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="pointer-coarse:h-10">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="pointer-coarse:h-10"
              onClick={() => last && onClose(last.project, last.sessions)}
            >
              Close project
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Ending({ project: p, sessions }: Asking) {
  const working = sessions.some(isBusy)
    ? "Something is running in it right now. "
    : p.crew.length > 0
      ? "Its worktrees changed in the last few minutes, so work may be going on. "
      : "";
  return (
    <>
      {working && <strong className="text-warn">{working}</strong>}
      This ends{" "}
      {sessions.map((s, i) => (
        <span key={s.id}>
          {i > 0 && ", "}
          <span className="font-mono">{s.name}</span>
        </span>
      ))}{" "}
      on {p.device} and everything running in{" "}
      {sessions.length > 1 ? "them" : "it"}, Claude included. The project&apos;s
      files stay as they are.
    </>
  );
}
