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

/**
 * The project's repo as a map, drawn by Holoscape: its history on a timeline
 * and the work going on now. Made the first time it's looked at.
 */
export function MapView({ project, port, slot, onShortcut }: ViewProps) {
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
    // Dark like the map, so it doesn't flash pale first.
    <div className="flex min-h-0 flex-1 flex-col bg-terminal">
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
