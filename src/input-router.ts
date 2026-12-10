import type { Point } from "./types";

export type InputSource = "gesture" | "keyboard";

export interface ResolvedInput {
  target: Point | null;
  source: InputSource;
}

export function resolveSteeringInput(
  keyboardTarget: Point | null,
  gestureTarget: Point | null,
  lastSource: InputSource,
): ResolvedInput {
  if (keyboardTarget) {
    return { target: keyboardTarget, source: "keyboard" };
  }
  if (gestureTarget) {
    return { target: gestureTarget, source: "gesture" };
  }
  return { target: null, source: lastSource };
}
