"use client";

import {
  AArrowDown,
  AArrowUp,
  Keyboard,
  Laptop,
  Monitor,
  Moon,
  Sun,
  UserRound,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Device } from "@/lib/devices";
import { cn } from "@/lib/utils";

/** Who tailscale serve says is looking; null straight from localhost. */
export type Viewer = {
  login: string;
  name: string | null;
  picture: string | null;
} | null;

const item = "pointer-coarse:py-2.5";

/** "Ada Lovelace" → "AL"; a login falls back to its first letter. */
function initials(viewer: NonNullable<Viewer>) {
  const words = (viewer.name ?? "").split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words.at(-1)![0]).toUpperCase();
  return (words[0] ?? viewer.login).slice(0, 1).toUpperCase();
}

function Avatar({ viewer, className }: { viewer: Viewer; className?: string }) {
  // A picture that won't load (offline, blocked) falls back to initials.
  const [broken, setBroken] = useState(false);
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 text-[11px] font-semibold text-primary select-none",
        className,
      )}
    >
      {viewer?.picture && !broken ? (
        // Tailscale hands us the identity provider's avatar URL; not ours to
        // optimise, and it shouldn't learn this page's address.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={viewer.picture}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="size-full object-cover"
        />
      ) : viewer ? (
        initials(viewer)
      ) : (
        <UserRound className="size-4" />
      )}
    </span>
  );
}

/**
 * Top right: who you are on the tailnet, how this screen looks, and the
 * devices behind the project list.
 */
export function UserMenu({
  viewer,
  devices,
  release,
  health,
  alert,
  fontSize,
  onFontSize,
  showKeys,
  onShowKeys,
}: {
  viewer: Viewer;
  devices: Device[];
  /** The release being served, or null when run from the source folder. */
  release: string | null;
  /** The project's machine's charts, shown on a phone, where the bar has no room. */
  health?: React.ReactNode;
  /** Flags the button when that machine is struggling. */
  alert?: "ok" | "warning" | "critical";
  fontSize: number;
  onFontSize(delta: number): void;
  showKeys: boolean;
  onShowKeys(show: boolean): void;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const label = viewer ? (viewer.name ?? viewer.login) : "Account";
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              aria-label={`${label}: account and settings${alert && alert !== "ok" ? " (machine under load)" : ""}`}
              className="relative flex size-8 shrink-0 items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-accent pointer-coarse:size-10"
            >
              <Avatar
                viewer={viewer}
                className="size-6 pointer-coarse:size-7"
              />
              {alert && alert !== "ok" && (
                <span
                  className={cn(
                    "absolute top-0.5 right-0.5 size-2 rounded-full ring-2 ring-background md:hidden",
                    alert === "critical" ? "bg-destructive" : "bg-bolt",
                  )}
                />
              )}
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        align="end"
        className="w-64"
        // Hand focus back to the terminal, not this button.
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex items-center gap-2.5 px-1.5 py-1.5">
          <Avatar viewer={viewer} className="size-9 text-sm" />
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">
              {viewer ? (viewer.name ?? viewer.login) : "This machine"}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {viewer
                ? viewer.name
                  ? viewer.login
                  : "Signed in with Tailscale"
                : "Opened on localhost"}
            </div>
          </div>
        </div>
        <DropdownMenuSeparator />

        {health && (
          <div className="md:hidden">
            <div className="px-1.5 py-1.5">{health}</div>
            <DropdownMenuSeparator />
          </div>
        )}

        <DropdownMenuLabel>Display</DropdownMenuLabel>
        {/* Stay open so the size can be stepped a few times. */}
        <DropdownMenuItem
          className={item}
          onSelect={(e) => {
            e.preventDefault();
            onFontSize(-1);
          }}
        >
          <AArrowDown /> Smaller text
          <DropdownMenuShortcut>{fontSize}px</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          className={item}
          onSelect={(e) => {
            e.preventDefault();
            onFontSize(1);
          }}
        >
          <AArrowUp /> Larger text
        </DropdownMenuItem>
        <DropdownMenuCheckboxItem
          className={item}
          checked={showKeys}
          onCheckedChange={(checked) => onShowKeys(checked === true)}
        >
          <Keyboard /> Key bar
        </DropdownMenuCheckboxItem>
        <DropdownMenuItem
          className={item}
          onSelect={() => setTheme(dark ? "light" : "dark")}
        >
          {dark ? <Sun /> : <Moon />} {dark ? "Light theme" : "Dark theme"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />

        <DropdownMenuLabel>Devices</DropdownMenuLabel>
        <ul className="px-1.5 pb-1">
          {devices.map((d) => {
            const Icon = d.laptop ? Laptop : Monitor;
            return (
              <li key={d.id} className="flex items-center gap-2 py-1 text-sm">
                <Icon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 truncate font-mono text-[13px]">
                  {d.id}
                </span>
                <span
                  className={cn(
                    "ml-auto flex shrink-0 items-center gap-1.5 text-xs",
                    d.online ? "text-muted-foreground" : "text-destructive",
                  )}
                >
                  {d.online ? (d.local ? "this hub" : "online") : d.problem}
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-full",
                      d.online ? "bg-bolt" : "bg-destructive/70",
                    )}
                  />
                </span>
              </li>
            );
          })}
        </ul>
        <DropdownMenuSeparator />
        <div className="px-1.5 py-1 font-mono text-[11px] break-all text-muted-foreground">
          {release ? `release ${release}` : "unreleased build"}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
