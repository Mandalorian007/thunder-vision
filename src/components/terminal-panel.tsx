"use client";

import {
  Bot,
  ChevronDown,
  Columns2,
  LoaderCircle,
  Pencil,
  PictureInPicture2,
  Skull,
  SquareTerminal,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { AttachButton } from "@/components/attach-button";
import { IconButton } from "@/components/icon-button";
import { KeyBar } from "@/components/key-bar";
import { RenameDialog } from "@/components/rename-dialog";
import { StatusDot } from "@/components/status-dot";
import { type PaneHandle, TerminalPane } from "@/components/terminal-pane";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  VoiceButton,
  VoiceCaption,
  type VoiceHandle,
} from "@/components/voice-button";
import type { Fleet, Session } from "@/lib/devices";
import { usePref } from "@/lib/prefs";
import { isBusy } from "@/lib/projects";
import { attachFiles } from "@/lib/upload";
import { call } from "@/lib/use-fleet";
import { cn } from "@/lib/utils";

/** Over the page, or beside it. On a phone it fills the screen either way. */
export type Layout = "float" | "side";

export type TerminalHandle = {
  /** Types into a session once it's connected, scrolled back or not. */
  type(session: Session, text: string): Promise<void>;
  focus(): void;
};

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The share of the width beside the page, in percent. */
const SPLIT = { min: 30, max: 70, initial: 45 };
const clampSplit = (n: number) =>
  Math.round(Math.min(SPLIT.max, Math.max(SPLIT.min, n)));

type Props = {
  ref: React.Ref<TerminalHandle>;
  /** Shown; a closed panel keeps its terminals connected. */
  open: boolean;
  /** The session in it, and all of its project's. */
  session: Session | null;
  sessions: Session[];
  /** Every session opened so far, of any project: switching is instant. */
  opened: Session[];
  layout: Layout;
  onLayout(layout: Layout): void;
  /** Tells the page a drag is on, so its frame doesn't swallow it. */
  onResizing(on: boolean): void;
  onClose(): void;
  onPick(session: Session): void;
  /** Another one in the same project. */
  onStart(shell: boolean): void;
  onRename(session: Session, to: string): Promise<boolean>;
  onEnd(session: Session): void;
  onFleet(fleet: Fleet): void;
  /** False while a status page, not you, brought a pane up. */
  mayFocus(): boolean;
  fontSize: number;
  showKeys: boolean;
};

/**
 * A project's sessions, one at a time, popped over its page or docked beside
 * it. One element in both, so changing over only resizes the terminal.
 */
export function TerminalPanel({
  ref,
  open,
  session,
  sessions,
  opened,
  layout,
  onLayout,
  onResizing,
  onClose,
  onPick,
  onStart,
  onRename,
  onEnd,
  onFleet,
  mayFocus,
  fontSize,
  showKeys,
}: Props) {
  const panes = useRef(new Map<string, PaneHandle>());
  const voice = useRef<VoiceHandle>(null);
  const [sending, setSending] = useState(false);
  const [dropping, setDropping] = useState(false);
  // The target outlives `dialog` so the text doesn't blank mid-animation.
  const [dialog, setDialog] = useState<"rename" | "end" | null>(null);
  const [target, setTarget] = useState<Session | null>(null);
  const [split, setSplit] = usePref<number>(
    "tv:split",
    SPLIT.initial,
    () => SPLIT.initial,
  );

  // Sticky Ctrl from the key bar.
  const [ctrl, setCtrl] = useState(false);
  const ctrlRef = useRef(false);
  const armCtrl = useCallback((armed: boolean) => {
    ctrlRef.current = armed;
    setCtrl(armed);
  }, []);

  const register = useCallback((id: string, handle: PaneHandle | null) => {
    if (handle) panes.current.set(id, handle);
    else panes.current.delete(id);
  }, []);

  const typeInto = (id: string) => (text: string) =>
    panes.current.get(id)?.send(text) ?? false;

  /** Scrolled back, tmux would take what's typed as copy mode's keys. */
  const goLive = async (s: Session) => {
    if (!s.inMode) return;
    const { device, name } = s;
    onFleet(await call("POST", "/api/sessions/live", { device, name }));
  };

  const focus = () => {
    // Popping the keyboard on a phone is worse than one extra tap.
    if (open && session && mayFocus()) panes.current.get(session.id)?.focus();
  };

  useImperativeHandle(ref, () => ({
    focus,
    async type(s, text) {
      await goLive(s);
      for (let i = 0; i < 40; i++) {
        if (typeInto(s.id)(text)) return;
        await pause(250);
      }
      throw new Error("The terminal didn't connect. Try again.");
    },
  }));

  const attach = async (files: File[]) => {
    if (!session || !files.length) return;
    if (await attachFiles(session.device, files, typeInto(session.id))) {
      focus();
    }
  };

  /** Presses Enter, after whatever is still being said has been typed. */
  const send = async () => {
    if (!session || sending) return;
    setSending(true);
    try {
      // A moment apart, or Claude Code takes the Enter as part of a paste.
      if (await voice.current?.finish()) await pause(150);
      await goLive(session);
      if (!typeInto(session.id)("\r")) {
        throw new Error("The terminal isn't connected yet. Try again.");
      }
      focus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send it");
    } finally {
      setSending(false);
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

  const ask = (what: "rename" | "end") => {
    setTarget(session);
    setDialog(what);
  };

  const side = layout === "side";
  return (
    <section
      aria-label="Terminal"
      style={{ "--split": `${split}%` } as React.CSSProperties}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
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
        e.preventDefault();
        setDropping(false);
        attach(Array.from(e.dataTransfer.files));
      }}
      className={cn(
        "absolute inset-0 z-30 flex flex-col bg-terminal pt-[env(safe-area-inset-top)] md:pt-0",
        side
          ? "md:relative md:inset-auto md:z-auto md:w-(--split) md:shrink-0 md:border-l"
          : "md:inset-y-3 md:right-3 md:left-auto md:w-[min(max(26rem,42%),calc(100%-1.5rem))] md:overflow-hidden md:rounded-xl md:border md:border-primary/70 md:shadow-2xl md:shadow-black/50",
        !open && "hidden",
      )}
    >
      {side && (
        <Splitter split={split} onSplit={setSplit} onResizing={onResizing} />
      )}
      {dropping && (
        <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-primary/60 bg-background/80 p-4 text-center text-sm text-foreground">
          Drop to upload and type its path
        </div>
      )}

      <header className="flex h-10 shrink-0 items-center gap-1 border-b bg-card pr-1 pl-1.5 pointer-coarse:h-12">
        {session && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                title="Sessions in this project"
                className="min-w-0 shrink gap-2 px-2 font-normal pointer-coarse:h-10"
              >
                <StatusDot activity={isBusy(session) ? "busy" : "quiet"} />
                <span className="truncate font-mono text-xs">
                  {session.name}
                </span>
                <ChevronDown className="size-3 shrink-0 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="min-w-52"
              onCloseAutoFocus={(e) => {
                e.preventDefault();
                if (!dialog) focus();
              }}
            >
              {sessions.length > 1 && (
                <>
                  <DropdownMenuRadioGroup value={session.id}>
                    {sessions.map((s) => (
                      <DropdownMenuRadioItem
                        key={s.id}
                        value={s.id}
                        onSelect={() => onPick(s)}
                        className={item}
                      >
                        <StatusDot activity={isBusy(s) ? "busy" : "quiet"} />
                        <span className="truncate font-mono text-xs">
                          {s.name}
                        </span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem
                className={item}
                onSelect={() => onStart(false)}
              >
                <Bot /> Another agent
              </DropdownMenuItem>
              <DropdownMenuItem className={item} onSelect={() => onStart(true)}>
                <SquareTerminal /> Plain shell
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className={item} onSelect={() => ask("rename")}>
                <Pencil /> Rename…
              </DropdownMenuItem>
              <DropdownMenuItem
                className={item}
                variant="destructive"
                onSelect={() => ask("end")}
              >
                <Skull /> End session…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <span className="shrink-0 truncate text-xs text-muted-foreground">
          {session?.device}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onLayout(side ? "float" : "side")}
          className="ml-auto hidden shrink-0 text-xs font-normal text-muted-foreground md:inline-flex pointer-coarse:h-10"
        >
          {side ? <PictureInPicture2 /> : <Columns2 />}
          {side ? "Pop out" : "Side by side"}
        </Button>
        <IconButton
          label="Close (it keeps running)"
          onClick={onClose}
          className="max-md:ml-auto"
        >
          <X />
        </IconButton>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        {opened.map((s) => (
          <TerminalPane
            key={s.id}
            id={s.id}
            device={s.device}
            session={s.name}
            active={open && s.id === session?.id}
            fontSize={fontSize}
            ctrlRef={ctrlRef}
            onCtrlConsumed={() => armCtrl(false)}
            register={register}
            mayFocus={mayFocus}
            inMode={s.inMode}
            onFleet={onFleet}
          />
        ))}
      </div>

      {showKeys && session && (
        <KeyBar
          ctrl={ctrl}
          onToggleCtrl={() => armCtrl(!ctrl)}
          onKey={(seq) => {
            armCtrl(false);
            typeInto(session.id)(seq);
          }}
        />
      )}
      <footer className="flex shrink-0 items-center gap-1.5 border-t bg-card p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:pb-1.5">
        <AttachButton onAttach={attach} />
        <VoiceButton
          ref={voice}
          target={open && session ? session.id : null}
          sink={() => (session ? typeInto(session.id) : null)}
        />
        <VoiceCaption hint="Talk, or attach a file" />
        <Button
          onClick={send}
          // Keeps focus (and the iOS keyboard) where it was.
          onPointerDown={(e) => e.preventDefault()}
          disabled={sending || !session}
          title="Press Enter in the terminal"
          className="shrink-0 pointer-coarse:h-10"
        >
          {sending && <LoaderCircle className="animate-spin" />} Send
        </Button>
      </footer>

      <RenameDialog
        name={target?.name ?? null}
        open={dialog === "rename"}
        onOpenChange={(next) => !next && setDialog(null)}
        onRename={async (_, to) => {
          const done = !!target && (await onRename(target, to));
          if (done) setDialog(null);
          return done;
        }}
        onCloseFocus={focus}
      />
      <EndDialog
        session={target}
        open={dialog === "end"}
        onClose={() => setDialog(null)}
        onEnd={onEnd}
        onCloseFocus={focus}
      />
    </section>
  );
}

const item = "pointer-coarse:py-2.5";

/**
 * The edge between the page and a docked terminal. A drag only moves a line;
 * the terminal takes its new size on release, since every size in between
 * would redraw the session for everyone attached.
 */
function Splitter({
  split,
  onSplit,
  onResizing,
}: {
  split: number;
  onSplit(split: number): void;
  onResizing(on: boolean): void;
}) {
  const [to, setTo] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  /** The share the panel would have with its edge at `x`. */
  const at = (x: number) => {
    const box = bar.current!.parentElement!.parentElement!;
    const { right, width } = box.getBoundingClientRect();
    return clampSplit(((right - x) / width) * 100);
  };
  const end = (commit: boolean) => {
    if (to === null) return;
    if (commit) onSplit(to);
    setTo(null);
    onResizing(false);
  };
  return (
    <div
      ref={bar}
      role="separator"
      aria-label="Resize the terminal"
      aria-orientation="vertical"
      aria-valuenow={split}
      aria-valuemin={SPLIT.min}
      aria-valuemax={SPLIT.max}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setTo(split);
        onResizing(true);
      }}
      onPointerMove={(e) => to !== null && setTo(at(e.clientX))}
      onPointerUp={() => end(true)}
      onPointerCancel={() => end(false)}
      onKeyDown={(e) => {
        const by = { ArrowLeft: 5, ArrowRight: -5 }[e.key];
        if (!by) return;
        e.preventDefault();
        onSplit(clampSplit(split + by));
      }}
      // Offset from the panel's own edge, whose width is `split`.
      style={
        to === null ? undefined : { left: `${((split - to) / split) * 100}%` }
      }
      className="group absolute inset-y-0 left-0 z-20 hidden w-3 -translate-x-1/2 cursor-col-resize touch-none items-center justify-center outline-none md:flex pointer-coarse:w-6"
    >
      <span
        className={cn(
          "h-10 w-1 rounded-full bg-primary/70 group-hover:bg-primary group-focus-visible:ring-2 group-focus-visible:ring-ring",
          to !== null && "h-full rounded-none bg-primary",
        )}
      />
    </div>
  );
}

function EndDialog({
  session,
  open,
  onClose,
  onEnd,
  onCloseFocus,
}: {
  session: Session | null;
  open: boolean;
  onClose(): void;
  onEnd(session: Session): void;
  onCloseFocus(): void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent
        size="sm"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onCloseFocus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            End <span className="font-mono">{session?.name}</span>?
          </AlertDialogTitle>
          <AlertDialogDescription>
            This ends the tmux session on {session?.device} and everything
            running in it, Claude included. It can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="pointer-coarse:h-10">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="pointer-coarse:h-10"
            onClick={() => session && onEnd(session)}
          >
            End session
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
