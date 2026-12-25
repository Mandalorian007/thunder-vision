"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Fleet } from "./devices";

const POLL_MS = 2000;

/**
 * At most one reload per RELOAD_GAP_MS, per tab, so a server that keeps
 * restarting (a run of saves, a crash loop) can't keep the page reloading.
 * Until then the page stays up and polls; the reload happens after the gap.
 */
const RELOAD_GAP_MS = 15_000;
function reloadAllowed() {
  try {
    const last = Number(sessionStorage.getItem("tv:reloadedAt")) || 0;
    if (Date.now() - last < RELOAD_GAP_MS) return false;
    sessionStorage.setItem("tv:reloadedAt", String(Date.now()));
  } catch {}
  return true;
}

/** A call that changes something. Throws with the server's own words. */
export async function call<T = Fleet>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body: object,
): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `It failed (${res.status})`);
  return data;
}

/**
 * The devices, projects and sessions, polled. Also reloads the page after a
 * server restart: a backgrounded tab (iOS especially) misses the HMR update,
 * and would otherwise show stale UI.
 */
export function useFleet(initial: Fleet) {
  const [fleet, setState] = useState(initial);
  // Bumped on every update, so a poll that started before a change can't
  // land afterwards and bring the old list back.
  const version = useRef(0);
  const setFleet = useCallback((next: Fleet) => {
    version.current++;
    setState(next);
  }, []);

  useEffect(() => {
    let stopped = false;
    let boot: string | null = null;
    const refresh = async () => {
      const before = version.current;
      try {
        const res = await fetch("/api/fleet", { cache: "no-store" });
        const seen = res.headers.get("X-TV-Boot");
        if (boot && seen && seen !== boot && reloadAllowed()) {
          return location.reload();
        }
        boot ??= seen;
        const next = res.ok ? await res.json() : null;
        if (next && !stopped && before === version.current) setFleet(next);
      } catch {}
    };
    const id = setInterval(refresh, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [setFleet]);

  return [fleet, setFleet] as const;
}
