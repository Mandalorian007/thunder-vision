"use client";

import { useCallback, useSyncExternalStore } from "react";

// A tiny external store so URL hash and localStorage prefs hydrate cleanly.
const listeners = new Set<() => void>();
export const notify = () => listeners.forEach((l) => l());
export function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("hashchange", listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("storage", listener);
  };
}

const storage = (scope: "device" | "tab") =>
  scope === "tab" ? sessionStorage : localStorage;

/**
 * Per-device preference, or one tab's own. Storage may be blocked (private
 * mode), so never trust it.
 */
export function usePref<T>(
  key: string,
  serverDefault: T,
  clientDefault: () => T,
  scope: "device" | "tab" = "device",
) {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        const stored = storage(scope).getItem(key);
        if (stored !== null) return stored;
      } catch {}
      return JSON.stringify(clientDefault());
    },
    () => JSON.stringify(serverDefault),
  );
  const set = useCallback(
    (next: T) => {
      try {
        storage(scope).setItem(key, JSON.stringify(next));
      } catch {}
      notify();
    },
    [key, scope],
  );
  return [JSON.parse(raw) as T, set] as const;
}
