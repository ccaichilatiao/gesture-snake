import type { Point, TrackedHand } from "./types";

const MIN_INDEX_LENGTH = 0.035;

export function fingerSteeringTarget(hand: TrackedHand): Point | null {
  const indexBase = hand.landmarks[5];
  const indexTip = hand.landmarks[8];
  if (!indexBase || !indexTip) {
    return null;
  }

  const directionX = indexBase.x - indexTip.x;
  const directionY = indexTip.y - indexBase.y;
  const length = Math.hypot(directionX, directionY);

  if (length >= MIN_INDEX_LENGTH) {
    return {
      x: 0.5 + (directionX / length) * 0.3,
      y: 0.5 + (directionY / length) * 0.3,
    };
  }

  return {
    x: Math.max(0, Math.min(1, 1 - indexTip.x)),
    y: Math.max(0, Math.min(1, indexTip.y)),
  };
}
