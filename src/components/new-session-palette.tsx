"use client";

import {
  ArrowLeft,
  Folder,
  FolderGit2,
  FolderInput,
  FolderPlus,
  GitBranchPlus,
  GitFork,
  Laptop,
  LoaderCircle,
  Monitor,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import {
  type Device,
  type Fleet,
  type Session,
  sessionId,
} from "@/lib/devices";
import {
  basename,
  GIT_URL,
  repoName,
  sessionNameForRel,
  toSessionName,
  uniqueName,
} from "@/lib/names";
import { searchDirs } from "@/lib/dir-search";
import { cn } from "@/lib/utils";
import type { Dir } from "@/server/repos";

/** A folder name or path under TV_ROOT that we could create. */
const NEW_REL = /^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/;
const RECENT_KEY = "tv:recentCommands";
const SUGGESTED = ["claude", "claude --resume", "claude --continue"];

function ago(ms: number) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 30 * 86_400) return `${Math.floor(s / 86_400)}d ago`;
  return `${Math.floor(s / (30 * 86_400))}mo ago`;
}

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((c) => typeof c === "string") : [];
  } catch {
    return [];
  }
}

function rememberCommand(command: string) {
  try {
    const next = [command, ...readRecent().filter((c) => c !== command)];
    localStorage.setItem(RECENT_KEY, JSON.stringify(next.slice(0, 6)));
  } catch {}
}

/** Everything needed to start a session; the options card edits a copy. */
type Plan = {
  /** Where it'll run, for display. */
  title: string;
  /** Sent to the server: relative to TV_ROOT, or "~/…" / "/…". */
  dir: string;
  name: string;
  create?: boolean;
  clone?: string;
  /** Offer `git init` (folder has no repo yet). */
  canGit: boolean;
  git?: boolean;
  command?: string;
  /**
   * Set for a listed folder: its plain session name. Further sessions there
   * are `<base>-<label>`, or `<base>-2`, `-3`… with no label.
   */
  base?: string;
  /** Sessions already in this folder. */
  here: Session[];
};

type Action = {
  key: string;
  icon: typeof Folder;
  label: string;
  hint: string;
  plan: Plan;
};

type Props = {
  open: boolean;
  onOpenChange(open: boolean): void;
  sessions: Session[];
  devices: Device[];
  /** Where a new session starts unless another is picked: the one in view. */
  defaultDevice: string | null;
  /** Switch to an existing session, by id. */
  onSwitch(id: string): void;
  onCreated(id: string, fleet: Fleet): void;
  /** Where focus goes when the palette closes (the active terminal). */
  onCloseFocus(): void;
};

export function NewSessionPalette({
  open,
  onOpenChange,
  sessions,
  devices,
  defaultDevice,
  onSwitch,
  onCreated,
  onCloseFocus,
}: Props) {
  // Only devices that are up can start anything.
  const online = devices.filter((d) => d.online);
  const [picked, setPicked] = useState<string | null>(null);
  const device =
    online.find((d) => d.id === picked)?.id ??
    online.find((d) => d.id === defaultDevice)?.id ??
    online[0]?.id ??
    null;
  const [dirs, setDirs] = useState<Dir[] | null>(null);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState("");
  /** Set while the options card is showing. */
  const [card, setCard] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** A session name typed up front; empty leaves the naming convention to it. */
  const [custom, setCustom] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // New results start from the top, where the best match is.
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [query]);

  // Fresh listing each time it opens; folders change while you work.
  useEffect(() => {
    if (!open || !device) return;
    let cancelled = false;
    fetch(`/api/dirs?device=${encodeURIComponent(device)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res.statusText)))
      .then((list: Dir[]) => !cancelled && setDirs(list))
      .catch(() => !cancelled && toast.error("Couldn't list your folders"));
    return () => {
      cancelled = true;
    };
  }, [open, device]);

  const pick = (id: string) => {
    if (id === device) return;
    // The other machine's folders, not these.
    setDirs(null);
    setCard(null);
    setPicked(id);
  };

  const close = () => {
    onOpenChange(false);
    setQuery("");
    setCustom("");
    setCard(null);
    setPicked(null);
  };

  const start = async (plan: Plan) => {
    if (!device) return;
    setBusy(plan.clone ? "Cloning…" : "Starting…");
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device,
          dir: plan.dir,
          name: plan.name,
          create: plan.create,
          clone: plan.clone,
          git: plan.git,
          command: plan.command,
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        toast(data.error, {
          action: {
            label: "Switch",
            onClick: () => {
              onSwitch(sessionId(device, data.name));
              close();
            },
          },
        });
        return;
      }
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      if (plan.command) rememberCommand(plan.command);
      onCreated(sessionId(device, data.name), data);
      close();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't create session",
      );
    } finally {
      setBusy(null);
    }
  };

  const all = dirs ?? [];
  const rootPath = all.find((d) => d.rel === "")?.path ?? "~/repos";
  const rootName = basename(rootPath);

  // A session "lives" in a folder if its active pane is there. A folder can
  // hold several: each new one gets the next free name.
  const mine = sessions.filter((s) => s.device === device);
  const taken = mine.map((s) => s.name);
  const running = new Map<string, Session[]>();
  for (const s of mine)
    running.set(s.path, [...(running.get(s.path) ?? []), s]);

  const dirPlan = (d: Dir): Plan => ({
    title: d.path,
    dir: d.rel,
    name: uniqueName(d.sessionName, taken),
    // Never offer to git init TV_ROOT itself.
    canGit: d.depth === 1 && !d.branch,
    base: d.sessionName,
    here: running.get(d.path) ?? [],
  });
  // A folder that already has a session asks first: join it, or another?
  // …unless a name was typed up front: then that name is the answer.
  const named = toSessionName(custom);
  const namedClash = named !== "" && taken.includes(named);
  const choose = (plan: Plan) => {
    if (!named) return plan.here.length > 0 ? setCard(plan) : start(plan);
    if (!namedClash) return start({ ...plan, name: named });
    toast(`${named} is already running`, {
      action: {
        label: "Switch",
        onClick: () => {
          if (device) onSwitch(sessionId(device, named));
          close();
        },
      },
    });
  };

  // Typed input that isn't an existing folder becomes an action.
  const raw = query.trim();
  const q = raw.startsWith(`${rootPath}/`)
    ? raw.slice(rootPath.length + 1)
    : raw;
  const searching = raw !== "";
  // Subfolders are noise until you search for them.
  const rest = searching
    ? GIT_URL.test(raw) || /^[~/]/.test(q)
      ? []
      : searchDirs(all, rootName, q)
    : all
        .filter((d) => d.depth < 2)
        .sort((a, b) => b.modifiedAt - a.modifiedAt);

  const actions: Action[] = [];
  if (GIT_URL.test(raw)) {
    const name = repoName(raw);
    actions.push({
      key: "__clone__",
      icon: GitFork,
      label: `Clone into ${rootPath}/${name}`,
      hint: raw,
      plan: {
        title: `${rootPath}/${name}`,
        dir: name,
        name: uniqueName(toSessionName(name), taken),
        clone: raw,
        canGit: false,
        here: [],
      },
    });
  } else if (/^[~/]/.test(q)) {
    actions.push({
      key: "__path__",
      icon: FolderInput,
      label: `Start in ${q}`,
      hint: "creates the folder if it's missing",
      plan: {
        title: q,
        dir: q,
        name: uniqueName(toSessionName(basename(q) || "root"), taken),
        create: true,
        canGit: true,
        here: [],
      },
    });
  } else if (
    // Not before the folders are in: an existing one would look new.
    dirs !== null &&
    NEW_REL.test(q) &&
    !all.some((d) => d.rel.toLowerCase() === q.toLowerCase())
  ) {
    const plan: Plan = {
      title: `${rootPath}/${q}`,
      dir: q,
      name: uniqueName(sessionNameForRel(q, rootName), taken),
      create: true,
      canGit: true,
      here: [],
    };
    actions.push(
      {
        key: "__create__",
        icon: FolderPlus,
        label: `Create ${plan.title}`,
        hint: "mkdir, then a new tmux session there",
        plan,
      },
      {
        key: "__create_git__",
        icon: GitBranchPlus,
        label: `Create ${plan.title} + git init`,
        hint: "a fresh repo to start in",
        plan: { ...plan, git: true },
      },
    );
  }

  // For Tab: which plan the highlighted row stands for.
  const plans = new Map<string, Plan>([
    ...rest.map((d) => [itemValue(d), dirPlan(d)] as const),
    ...actions.map((a) => [a.key, a.plan] as const),
  ]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
    >
      <DialogContent
        showCloseButton={false}
        // The search box, not the device picker above it.
        onOpenAutoFocus={(e) => {
          const input = (e.currentTarget as HTMLElement | null)?.querySelector(
            "[cmdk-input]",
          );
          if (input instanceof HTMLElement) {
            e.preventDefault();
            input.focus();
          }
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onCloseFocus();
        }}
        onEscapeKeyDown={(e) => {
          // Esc on the card steps back to the list instead of closing.
          if (card) {
            e.preventDefault();
            setCard(null);
          }
        }}
        // Pinned near the top so a phone keyboard never covers the results.
        className="top-[max(1rem,10dvh)] translate-y-0 gap-0 overflow-hidden rounded-xl! p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">New session</DialogTitle>
        <DialogDescription className="sr-only">
          Pick the machine and a folder to start a tmux session in, or type a
          new folder, a path, or a git URL.
        </DialogDescription>

        <div className="flex items-center gap-2 border-b pr-2">
          <DevicePicker devices={devices} value={device} onPick={pick} />
          {!card && (
            <Input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                // Enter goes back to picking the folder.
                if (e.key !== "Enter") return;
                e.preventDefault();
                searchRef.current?.focus();
              }}
              aria-label="Session name (optional)"
              aria-invalid={namedClash}
              placeholder="Name (optional)"
              title={
                named && named !== custom.trim()
                  ? `tmux will call it ${named}`
                  : undefined
              }
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="h-7 w-40 shrink-0 font-mono text-xs pointer-coarse:h-9 pointer-coarse:text-base"
            />
          )}
        </div>
        {card ? (
          <OptionsCard
            plan={card}
            initialName={named}
            taken={taken}
            busy={busy}
            onBack={() => setCard(null)}
            onStart={start}
            onSwitch={(id) => {
              onSwitch(id);
              close();
            }}
          />
        ) : (
          <Command
            loop
            // searchDirs ranks the folders; cmdk's fuzzy match over whole
            // paths matched nearly everything.
            shouldFilter={false}
            value={highlighted}
            onValueChange={setHighlighted}
            onKeyDown={(e) => {
              const plan = plans.get(highlighted);
              if (e.key === "Tab" && !e.shiftKey && plan && !busy) {
                e.preventDefault();
                setCard(plan);
              }
            }}
          >
            <CommandInput
              ref={searchRef}
              value={query}
              onValueChange={setQuery}
              placeholder="Search folders, or a new name, path or git URL…"
              // 16px stops iOS zooming in on focus.
              className="pointer-coarse:text-base"
            />
            <CommandList ref={listRef} className="max-h-[min(24rem,50dvh)]">
              <CommandEmpty>
                {dirs === null && device ? (
                  <span className="inline-flex items-center gap-2">
                    <LoaderCircle className="size-4 animate-spin" /> Reading
                    folders…
                  </span>
                ) : device ? (
                  "No folders match."
                ) : (
                  "No device is reachable."
                )}
              </CommandEmpty>

              {rest.length > 0 && (
                <CommandGroup heading={searching ? "Folders" : "Recent"}>
                  {rest.map((d) => (
                    <DirItem
                      key={d.rel}
                      dir={d}
                      disabled={!!busy}
                      note={
                        <>
                          {running.has(d.path) && (
                            <span className="text-bolt">
                              ● {running.get(d.path)!.length}
                            </span>
                          )}
                          {d.branch && (
                            <span className="max-w-24 truncate font-mono">
                              {d.branch}
                            </span>
                          )}
                          <span className="tabular-nums">
                            {ago(d.modifiedAt)}
                          </span>
                        </>
                      }
                      onSelect={() => choose(dirPlan(d))}
                      onOptions={() => setCard(dirPlan(d))}
                    />
                  ))}
                </CommandGroup>
              )}
              {/* After the folders: Enter on a half-typed name opens the
                  match, not a new folder. */}
              {actions.length > 0 && (
                <CommandGroup heading="New" forceMount>
                  {actions.map((a) => (
                    <CommandItem
                      key={a.key}
                      value={a.key}
                      forceMount
                      disabled={!!busy}
                      onSelect={() => choose(a.plan)}
                      className="group gap-3 py-2 pointer-coarse:py-3"
                    >
                      <a.icon className="text-primary" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[13px]">
                          {a.label}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {a.hint}
                        </div>
                      </div>
                      <OptionsButton onClick={() => setCard(a.plan)} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>

            <div
              className={cn(
                "flex items-center gap-3 border-t px-3 py-2 text-xs text-muted-foreground",
                !busy && "pointer-coarse:hidden",
              )}
            >
              {busy ? (
                <span className="inline-flex items-center gap-1.5">
                  <LoaderCircle className="size-3.5 animate-spin" /> {busy}
                </span>
              ) : (
                <>
                  <span>
                    <Kbd>↵</Kbd> open
                    {named && (
                      <>
                        {" as "}
                        <span
                          className={cn(
                            "font-mono",
                            namedClash ? "text-destructive" : "text-foreground",
                          )}
                        >
                          {named}
                        </span>
                        {namedClash && " (already running)"}
                      </>
                    )}
                  </span>
                  <span>
                    <Kbd>⇥</Kbd> options
                  </span>
                  <span>
                    <Kbd>esc</Kbd> close
                  </span>
                </>
              )}
            </div>
          </Command>
        )}
      </DialogContent>
    </Dialog>
  );
}

const itemValue = (d: Dir) => d.rel || d.path;

/** Which machine the session starts on. One that's away can't be picked. */
function DevicePicker({
  devices,
  value,
  onPick,
}: {
  devices: Device[];
  value: string | null;
  onPick(id: string): void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Device"
      className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-2 py-1.5"
    >
      <span className="px-1 text-xs text-muted-foreground">On</span>
      {devices.map((d) => {
        const Icon = d.laptop ? Laptop : Monitor;
        return (
          <button
            key={d.id}
            type="button"
            role="radio"
            aria-checked={d.id === value}
            disabled={!d.online}
            // Arrow keys and typing stay with the folder list.
            tabIndex={-1}
            onClick={() => onPick(d.id)}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-checked:bg-accent aria-checked:text-accent-foreground pointer-coarse:h-9 pointer-coarse:px-3"
          >
            <Icon aria-hidden className="size-3.5" />
            {d.id}
            {!d.online && <span>· {d.problem ?? "offline"}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Opens the options card for a row; always visible on touch, where Tab isn't. */
function OptionsButton({ onClick }: { onClick(): void }) {
  return (
    <button
      type="button"
      aria-label="Options"
      tabIndex={-1}
      // cmdk selects on click; this button must not also start the session.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="-my-1 flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 group-data-[selected=true]:opacity-100 hover:bg-background hover:text-foreground pointer-coarse:size-9 pointer-coarse:opacity-100 [&_svg]:size-4"
    >
      <SlidersHorizontal />
    </button>
  );
}

function DirItem({
  dir,
  note,
  disabled,
  onSelect,
  onOptions,
}: {
  dir: Dir;
  note: React.ReactNode;
  disabled: boolean;
  onSelect(): void;
  onOptions?(): void;
}) {
  const Icon = dir.branch ? FolderGit2 : Folder;
  return (
    <CommandItem
      value={itemValue(dir)}
      disabled={disabled}
      onSelect={onSelect}
      className="group gap-3 py-2 pointer-coarse:py-3"
    >
      <Icon className="text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate font-mono text-[13px]">
        {dir.rel ? (
          dir.rel.replace("/", " / ")
        ) : (
          <>
            {dir.path}{" "}
            <span className="font-sans text-xs text-muted-foreground">
              (shell here)
            </span>
          </>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {note}
      </span>
      {onOptions && <OptionsButton onClick={onOptions} />}
    </CommandItem>
  );
}

function OptionsCard({
  plan,
  initialName,
  taken,
  busy,
  onBack,
  onStart,
  onSwitch,
}: {
  plan: Plan;
  /** A name typed before the card opened; it wins over the convention. */
  initialName: string;
  /** Session names in use on the device. */
  taken: string[];
  busy: string | null;
  onBack(): void;
  onStart(plan: Plan): void;
  onSwitch(id: string): void;
}) {
  // A further session in a folder is named by a label; the first, in full.
  const labelled = plan.here.length > 0 && !!plan.base;
  const [name, setName] = useState(labelled ? "" : initialName || plan.name);
  const [command, setCommand] = useState(plan.command ?? "");
  const [git, setGit] = useState(plan.git ?? false);
  const [recent] = useState(readRecent);
  const label = labelled ? toSessionName(name) : "";
  /** The name the label gives; typing a name of your own overrides it. */
  const derived = labelled
    ? label
      ? `${plan.base}-${label}`
      : plan.name
    : toSessionName(name) || plan.name;
  const [own, setOwn] = useState<string | null>(
    (labelled && initialName) || null,
  );
  const finalName = (own !== null && toSessionName(own)) || derived;
  const clash = taken.includes(finalName);
  // Claude Code makes and enters the worktree itself, under the same label.
  const chips = [
    ...new Set([
      ...(label ? [`claude --worktree ${label}`] : []),
      ...recent,
      ...SUGGESTED,
    ]),
  ].slice(0, 6);

  const submit = () =>
    onStart({
      ...plan,
      name: finalName,
      command: command.trim() || undefined,
      git: plan.canGit && git,
    });

  return (
    <form
      className="flex flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !clash) submit();
      }}
    >
      <div className="flex items-center gap-2 border-b px-2 py-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Back"
          onClick={onBack}
          className="size-8 pointer-coarse:size-10"
        >
          <ArrowLeft />
        </Button>
        <div className="min-w-0">
          <div className="text-sm font-medium">
            {plan.clone
              ? "Clone and start"
              : plan.here.length > 0
                ? "Another session"
                : "New session"}
          </div>
          <div className="truncate font-mono text-xs text-muted-foreground">
            {plan.title}
          </div>
        </div>
      </div>

      {plan.here.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b px-4 py-2.5 text-xs text-muted-foreground">
          <span>Already here:</span>
          {plan.here.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSwitch(s.id)}
              className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-foreground transition-colors hover:bg-accent pointer-coarse:px-2.5 pointer-coarse:py-1.5"
            >
              <span className="text-bolt">●</span> {s.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-4 p-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">
            {labelled ? "Label" : "Session name"}
          </span>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={labelled ? "what it's for, e.g. fix-login" : plan.name}
            autoFocus={labelled}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="font-mono pointer-coarse:h-10 pointer-coarse:text-base"
          />
          {!labelled &&
            (clash ? (
              <span className="text-xs text-destructive">
                <span className="font-mono">{finalName}</span> is already
                running
              </span>
            ) : (
              finalName !== name.trim() && (
                <span className="text-xs text-muted-foreground">
                  tmux will call it{" "}
                  <span className="font-mono">{finalName}</span>
                </span>
              )
            ))}
        </label>

        {labelled && (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Session name{" "}
              <span className="font-normal">(from the label, or your own)</span>
            </span>
            <Input
              value={own ?? derived}
              onChange={(e) => setOwn(e.target.value)}
              placeholder={derived}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-invalid={clash}
              className="font-mono pointer-coarse:h-10 pointer-coarse:text-base"
            />
            {clash ? (
              <span className="text-xs text-destructive">
                <span className="font-mono">{finalName}</span> is already
                running
              </span>
            ) : (
              own !== null &&
              finalName !== own.trim() && (
                <span className="text-xs text-muted-foreground">
                  tmux will call it{" "}
                  <span className="font-mono">{finalName}</span>
                </span>
              )
            )}
          </label>
        )}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="tv-start-command"
            className="text-xs font-medium text-muted-foreground"
          >
            Start command{" "}
            <span className="font-normal">
              (optional, typed into the shell)
            </span>
          </label>
          <Input
            id="tv-start-command"
            autoFocus={!labelled}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="just a shell"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="font-mono pointer-coarse:h-10 pointer-coarse:text-base"
          />
          <div className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCommand(command === c ? "" : c)}
                aria-pressed={command === c}
                className="rounded-md border px-2 py-0.5 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary pointer-coarse:px-2.5 pointer-coarse:py-1.5"
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {plan.canGit && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={git}
              onChange={(e) => setGit(e.target.checked)}
              className="size-4 accent-primary pointer-coarse:size-5"
            />
            <span>
              <span className="font-mono">git init</span>{" "}
              <span className="text-muted-foreground">
                {plan.create ? "the new folder" : "this folder"}
              </span>
            </span>
          </label>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t px-4 py-3">
        {busy && (
          <span className="mr-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <LoaderCircle className="size-3.5 animate-spin" /> {busy}
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={onBack}
          className="pointer-coarse:h-10"
        >
          Back
        </Button>
        <Button
          type="submit"
          disabled={!!busy || clash}
          className="pointer-coarse:h-10"
        >
          {plan.clone ? "Clone & start" : "Start session"}
          <Kbd className="ml-1 pointer-coarse:hidden">↵</Kbd>
        </Button>
      </div>
    </form>
  );
}
