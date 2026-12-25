"use client";

import { Map as MapIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { createPortal } from "react-dom";
import {
  Notice,
  originOf,
  OwnTab,
  PageFrame,
  type ViewProps,
} from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { mapPath } from "@/lib/reports";
import { cn } from "@/lib/utils";

/**
 * The project's repo as a map, drawn by Holoscape: its history on a timeline
 * and the work going on now. Made the first time it's looked at.
 */
export function MapView({
  project,
  port,
  slot,
  onShortcut,
  underButton,
}: ViewProps & {
  /** The Terminal button floats over the bottom right corner. */
  underButton: boolean;
}) {
  const { device, dir, name } = project;
  const [map, setMap] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // It never got an answer, as when a phone sleeps mid-request.
  const [cut, setCut] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const again = () => {
    setProblem(null);
    setCut(false);
    setAttempt(attempt + 1);
  };
  const onVisible = useEffectEvent(() => {
    if (cut && document.visibilityState === "visible") again();
  });
  useEffect(() => {
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => {
    let gone = false;
    (async () => {
      const res = await fetch("/api/maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device, dir }),
      }).catch(() => null);
      if (!res) {
        if (!gone) setCut(true);
        throw new Error("The connection dropped.");
      }
      const data = await res.json().catch(() => ({}));
      if (data.error === "No such call") {
        throw new Error(`Thunder Vision on ${device} needs an update first.`);
      }
      if (!res.ok || !data.map) {
        throw new Error(data.error ?? "Thunder Vision didn't answer.");
      }
      if (!gone) setMap(data.map);
    })().catch((err) => {
      if (!gone) setProblem(err instanceof Error ? err.message : "It failed");
    });
    return () => {
      gone = true;
    };
  }, [device, dir, attempt]);

  if (map === null) {
    return problem ? (
      <Notice icon={<MapIcon />} title="Couldn't open the map">
        <p className="break-words">{problem}</p>
        <Button
          variant="outline"
          onClick={again}
          className="mt-1 pointer-coarse:h-10"
        >
          Try again
        </Button>
      </Notice>
    ) : (
      <Notice icon={<MapIcon />} title="Reading the repo's history…" />
    );
  }

  const src = originOf(port) + mapPath(device, map);
  return (
    // The map's own background, so it doesn't flash pale first and the room
    // left under it doesn't show. That room keeps the Terminal button off the
    // controls the map has along its bottom edge.
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col bg-[#070b12]",
        underButton && "pb-[calc(5.5rem+env(safe-area-inset-bottom))]",
      )}
    >
      {slot && createPortal(<OwnTab href={src} />, slot)}
      <PageFrame
        src={src}
        port={port}
        title={`Map of ${name}`}
        onShortcut={onShortcut}
      />
    </div>
  );
}
