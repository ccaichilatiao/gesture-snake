import type { Point, TrackedHand } from "./types";

export function fingerSteeringTarget(hand: TrackedHand): Point | null {
  const indexTip = hand.landmarks[8];
  if (!indexTip) {
    return null;
  }

  return {
    x: Math.max(0, Math.min(1, 1 - indexTip.x)),
    y: Math.max(0, Math.min(1, indexTip.y)),
  };
}
