export { cn } from "cn";

/** Fingers, mostly: a phone or a tablet. */
export const isTouch = () => matchMedia("(pointer: coarse)").matches;
