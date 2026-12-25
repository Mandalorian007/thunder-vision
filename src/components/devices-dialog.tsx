"use client";

import {
  Check,
  Copy,
  Laptop,
  LoaderCircle,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { MiniStats, useStats } from "@/components/device-stats";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { copyText } from "@/lib/clipboard";
import {
  commitOf,
  type Device,
  differs,
  type Fleet,
  toDeviceId,
  UPDATE_SESSION,
} from "@/lib/devices";
import { idleLabel } from "@/lib/projects";
import { call } from "@/lib/use-fleet";
import { cn } from "@/lib/utils";

const REPO = "https://github.com/Mandalorian007/thunder-vision";
/** Where the new machine keeps its checkout, out of the way of its projects. */
const SOURCE = "~/.thunder-vision/source";

const failed = (err: unknown) =>
  toast.error(err instanceof Error ? err.message : "It didn't work");

type Props = {
  fleet: Fleet;
  /** What the hub itself runs. */
  release: string | null;
  onFleet(fleet: Fleet): void;
  /** A device has another name now, and so do its projects' ids. */
  onRenamed(from: string, to: string): void;
  /** Shows the terminal of a session, by its id. */
  onShow(session: string): void;
};

/** Every machine whose projects show up here, and how to add one. */
export function DevicesDialog({
  open,
  onOpenChange,
  ...props
}: Props & { open: boolean; onOpenChange(open: boolean): void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="top-[max(1rem,10dvh)] max-h-[85dvh] translate-y-0 overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>Devices</DialogTitle>
          <DialogDescription>
            The machines whose projects show up here.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y border-y">
          {props.fleet.devices.map((d) => (
            <DeviceRow key={d.id} device={d} {...props} />
          ))}
        </ul>
        <AddDevice />
      </DialogContent>
    </Dialog>
  );
}

/** Under the name: whether it's up, and whether it runs what the hub does. */
function state(d: Device, release: string | null) {
  if (!d.online) {
    if (!d.seenAt) return d.problem;
    const gone = idleLabel(Math.floor((Date.now() - d.seenAt) / 1000));
    return `${d.problem} · last seen ${gone === "now" ? "just now" : `${gone} ago`}`;
  }
  if (d.local) return "this hub";
  if (differs(d.release, release)) {
    return `on ${commitOf(d.release)}, the hub is on ${commitOf(release)}`;
  }
  return d.release ? "same version as the hub" : "version unknown";
}

function DeviceRow({
  device: d,
  fleet,
  release,
  onFleet,
  onRenamed,
  onShow,
}: Props & { device: Device }) {
  const [mode, setMode] = useState<"rename" | "remove" | null>(null);
  const [busy, setBusy] = useState(false);
  const stats = useStats(d.online ? d.id : null);
  const Icon = d.laptop ? Laptop : Monitor;
  const projects = fleet.projects.filter((p) => p.device === d.id).length;
  const sessions = fleet.sessions.filter((s) => s.device === d.id);
  const updating = sessions.find((s) => s.name === UPDATE_SESSION);
  const behind = !d.online || differs(d.release, release);

  /** One call at a time; true once it worked. */
  const change = async (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    more: object = {},
  ) => {
    setBusy(true);
    try {
      onFleet(await call(method, path, { device: d.id, ...more }));
      return true;
    } catch (err) {
      failed(err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-start gap-3">
        <Icon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-mono text-sm">{d.id}</span>
            <span
              aria-hidden
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                d.online ? "bg-bolt" : "bg-destructive/70",
              )}
            />
          </div>
          <div className="text-xs text-muted-foreground">
            {state(d, release)}
          </div>
          <div className="text-xs text-muted-foreground">
            {projects} {projects === 1 ? "project" : "projects"}
            {d.online &&
              ` · ${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`}
          </div>
        </div>
        {stats && <MiniStats stats={stats} />}
      </div>

      {mode === "rename" ? (
        <RenameForm
          name={d.id}
          busy={busy}
          onCancel={() => setMode(null)}
          onRename={async (to) => {
            if (await change("PATCH", "/api/devices", { to })) {
              onRenamed(d.id, to);
            }
          }}
        />
      ) : mode === "remove" ? (
        <div className="flex flex-wrap items-center gap-2 pl-7">
          <p className="basis-full text-xs text-muted-foreground">
            The hub forgets its address and secret. Nothing on {d.id} is
            deleted, and its sessions keep running.
          </p>
          <Action onClick={() => setMode(null)}>Cancel</Action>
          <Action
            variant="destructive"
            disabled={busy}
            onClick={() => change("DELETE", "/api/devices")}
          >
            Remove
          </Action>
        </div>
      ) : (
        !d.local && (
          <div className="flex flex-wrap gap-2 pl-7 empty:hidden">
            {updating ? (
              <Action onClick={() => onShow(updating.id)}>
                <LoaderCircle className="animate-spin" /> Updating: watch
              </Action>
            ) : (
              d.canUpdate &&
              behind && (
                <Action
                  disabled={busy}
                  onClick={() => change("POST", "/api/devices/update")}
                >
                  <RefreshCw /> Update
                </Action>
              )
            )}
            {d.paired && (
              <>
                <Action onClick={() => setMode("rename")}>
                  <Pencil /> Rename
                </Action>
                <Action onClick={() => setMode("remove")}>
                  <Trash2 /> Remove
                </Action>
              </>
            )}
          </div>
        )
      )}
    </li>
  );
}

const Action = (props: React.ComponentProps<typeof Button>) => (
  <Button
    type="button"
    variant="outline"
    size="sm"
    className="pointer-coarse:h-10 pointer-coarse:px-3.5"
    {...props}
  />
);

function RenameForm({
  name,
  busy,
  onCancel,
  onRename,
}: {
  name: string;
  busy: boolean;
  onCancel(): void;
  onRename(to: string): void;
}) {
  const [value, setValue] = useState(name);
  const next = value.trim() && toDeviceId(value);
  return (
    <form
      className="flex items-center gap-2 pl-7"
      onSubmit={(e) => {
        e.preventDefault();
        if (next === name) onCancel();
        else if (next && !busy) onRename(next);
      }}
    >
      <Input
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={`New name for ${name}`}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className="h-7 font-mono text-sm pointer-coarse:h-10 pointer-coarse:text-base"
      />
      <Action onClick={onCancel}>Cancel</Action>
      <Action type="submit" variant="default" disabled={!next || busy}>
        Rename
      </Action>
    </form>
  );
}

/** A command with a code that works once, to paste on the new machine. */
function AddDevice() {
  const [code, setCode] = useState<{ code: string; expiresAt: number }>();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const get = async () => {
    setBusy(true);
    try {
      setCode(await call("POST", "/api/devices/code", {}));
      setCopied(false);
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };

  if (!code) {
    return (
      <Button
        variant="outline"
        onClick={get}
        disabled={busy}
        className="justify-self-start pointer-coarse:h-10"
      >
        <Plus /> Add a machine
      </Button>
    );
  }
  if (!location.hostname.endsWith(".ts.net")) {
    return (
      <p className="text-xs text-muted-foreground">
        Open Thunder Vision at its https://….ts.net address to add a machine:
        the new one needs an address it can reach.
      </p>
    );
  }
  const command = `[ -d ${SOURCE} ] || git clone ${REPO} ${SOURCE}; cd ${SOURCE} && git pull --ff-only && pnpm install && pnpm pair ${location.origin} ${code.code}`;
  const until = new Date(code.expiresAt).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-sm">Run this in a terminal on the new machine:</p>
      <pre className="rounded-md border bg-muted/40 p-3 font-mono text-xs break-all whitespace-pre-wrap select-all">
        {command}
      </pre>
      <div className="flex items-center gap-2">
        <Action
          variant="default"
          onClick={async () => setCopied(await copyText(command))}
        >
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
        </Action>
        <Action onClick={get} disabled={busy}>
          New code
        </Action>
      </div>
      <p className="text-xs text-muted-foreground">
        Works once, until {until}. The machine needs macOS, Node 22+, pnpm,
        tmux, git and Tailscale, signed in to your tailnet. It takes a few
        minutes, then shows up above.
      </p>
    </div>
  );
}
