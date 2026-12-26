import { useSyncExternalStore } from "react";
import { notify, subscribe } from "@/lib/prefs";

function readHash() {
  const raw = window.location.hash.slice(1);
  try {
    return raw ? decodeURIComponent(raw) : null;
  } catch {
    return null;
  }
}

/**
 * The project in view lives in the URL hash, so it can be linked to.
 * `undefined` on the server, which never sees it.
 */
export const useHash = () =>
  useSyncExternalStore<string | null | undefined>(
    subscribe,
    readHash,
    () => undefined,
  );

export function setHash(id: string) {
  history.replaceState(null, "", `#${encodeURIComponent(id)}`);
  notify();
}
