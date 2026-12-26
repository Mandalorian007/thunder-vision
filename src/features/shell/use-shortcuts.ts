import { useEffect, useEffectEvent, useRef } from "react";
import { isTouch } from "@/lib/utils";

/**
 * Hands ⌘K and ⌥1–⌥9 to `run`, by key code; it says whether it took one.
 * `fromFrame` is for those a status page or map passes on, and `mayFocus` says
 * whether the terminal may take the keyboard by itself.
 */
export function useShortcuts(run: (code: string) => boolean) {
  // A status page with focus sends them here too. It is a script, so it could
  // send one while you type into it: the terminal doesn't take the keyboard
  // after one of these until you click or press a shortcut here yourself. On
  // touch it never does by itself: that would pop the on-screen keyboard.
  const fromPage = useRef(false);
  const mayFocus = () => !fromPage.current && !isTouch();
  const fromFrame = (code: string) => {
    fromPage.current = true;
    run(code);
  };
  const onPointer = useEffectEvent(() => {
    fromPage.current = false;
  });
  // Capture phase, so these win over the focused terminal.
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const finds = e.metaKey && !e.altKey && !e.ctrlKey && e.code === "KeyK";
    const jumps =
      e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code);
    if (!finds && !jumps) return;
    fromPage.current = false;
    if (!run(e.code)) return;
    e.preventDefault();
    e.stopPropagation();
  });
  useEffect(() => {
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  return { mayFocus, fromFrame };
}
