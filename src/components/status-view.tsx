"use client";

import { ChevronDown, FileChartColumn, Files, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Code,
  Notice,
  originOf,
  OwnTab,
  PageFrame,
  type ViewProps,
} from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Project } from "@/lib/devices";
import { type Commit, idleLabel, type Worker } from "@/lib/projects";
import { reportPath } from "@/lib/reports";

const title = (name: string) => name.replace(/\.html?$/i, "");

/** A project's status pages: its own, and its worktrees'. */
export function StatusView({
  project,
  port,
  slot,
  onShortcut,
  onAsk,
}: ViewProps & {
  /** Set the folder up and hand the agent its instructions. */
  onAsk(): Promise<void>;
}) {
  const pages = (project.reports?.pages ?? []).map((p) => ({
    ...p,
    path: reportPath(project.device, p.dir, p.name),
  }));
  // Stays on the page being read when a newer one turns up.
  const [picked, setPicked] = useState<string | null>(null);
  // Where the frame says it is: links inside it move between pages.
  const [at, setAt] = useState<string | null>(null);
  // Picking a page again goes back to it, so each pick is a new frame.
  const [pick, setPick] = useState(0);
  if (!picked && pages[0]) setPicked(pages[0].path);

  if (!picked) return <NoPages project={project} onAsk={onAsk} />;

  const origin = originOf(port);
  const shown = at ?? picked;
  const current = pages.find((p) => p.path === shown);
  const controls = (
    <div className="flex min-w-0 items-center text-xs text-muted-foreground">
      {pages.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              title="Pages"
              className="h-7 max-w-36 min-w-0 gap-1 px-1.5 text-xs font-normal pointer-coarse:h-10"
            >
              <Files className="size-4 @min-[38rem]:hidden" />
              <span className="truncate @max-[38rem]:sr-only">
                {current ? title(current.name) : "Pages"}
              </span>
              <ChevronDown className="size-3 shrink-0 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-[90vw]">
            <DropdownMenuRadioGroup
              value={shown}
              onValueChange={(path) => {
                setPicked(path);
                setAt(null);
                setPick(pick + 1);
              }}
            >
              {pages.map((p) => (
                <DropdownMenuRadioItem
                  key={p.path}
                  value={p.path}
                  className="pointer-coarse:min-h-10"
                >
                  <span className="truncate">{title(p.name)}</span>
                  {p.branch && (
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {p.branch}
                    </span>
                  )}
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
      <OwnTab href={origin + shown} />
    </div>
  );

  return (
    <>
      {slot && createPortal(controls, slot)}
      <Crew crew={project.crew} />
      <PageFrame
        key={pick}
        src={origin + picked}
        port={port}
        title={`Status of ${project.name}`}
        onAt={setAt}
        onShortcut={onShortcut}
      />
    </>
  );
}

const CREW_NAMED = 3;

/** Who is working in the project's worktrees right now; gone when nobody is. */
function Crew({ crew }: { crew: Worker[] }) {
  if (!crew.length) return null;
  const rest = crew.length - CREW_NAMED;
  return (
    <p
      title={crew.map((w) => w.branch).join("\n")}
      className="shrink-0 truncate border-b bg-card px-4 py-1.5 text-xs text-muted-foreground"
    >
      <span className="font-medium text-warn">{crew.length} working</span>
      {crew.slice(0, CREW_NAMED).map((w) => (
        <span key={w.branch}>
          {" · "}
          <span className="font-mono">{w.branch}</span>
        </span>
      ))}
      {rest > 0 && ` · +${rest}`}
    </p>
  );
}

/** Nothing written yet: what git knows, and a way to get a page. */
function NoPages({
  project,
  onAsk,
}: {
  project: Project;
  onAsk(): Promise<void>;
}) {
  const { device, dir, reports, online } = project;
  const [asking, setAsking] = useState(false);
  const [commits, setCommits] = useState<Commit[]>([]);

  useEffect(() => {
    let gone = false;
    fetch(`/api/commits?${new URLSearchParams({ device, dir })}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => !gone && setCommits(list))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [device, dir]);

  return (
    <>
      <Crew crew={project.crew} />
      <Notice icon={<FileChartColumn />} title="No status page yet">
        {!reports ? (
          <p>They belong to a project folder, and this isn&apos;t one.</p>
        ) : (
          online && (
            <>
              <Button
                disabled={asking}
                onClick={() => {
                  setAsking(true);
                  onAsk().finally(() => setAsking(false));
                }}
                className="pointer-coarse:h-10"
              >
                <Send /> Ask the agent for one
              </Button>
              <p className="text-xs">
                Or put any <Code>.html</Code> file in <Code>{reports.dir}</Code>
                . It stays out of git and updates here as it changes.
              </p>
            </>
          )
        )}
        {commits.length > 0 && (
          <section className="mt-4 w-full text-left">
            <h2 className="mb-1 text-xs font-medium">Latest commits</h2>
            <ul className="divide-y border-y">
              {commits.map((c) => (
                <li key={c.hash} className="flex gap-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-foreground">
                    {c.subject}
                  </span>
                  <span className="shrink-0 text-xs leading-5 tabular-nums">
                    {idleLabel(c.ageSeconds)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Notice>
    </>
  );
}
