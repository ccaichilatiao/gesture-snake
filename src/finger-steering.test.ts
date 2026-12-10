import { describe, expect, it } from "vitest";
import { fingerSteeringTarget } from "./finger-steering";
import type { TrackedHand } from "./types";

function handWithTip(x: number, y: number): TrackedHand {
  const landmarks = Array.from({ length: 21 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
  }));
  landmarks[8] = { x, y, z: 0 };
  return {
    id: 1,
    palm: { x, y },
    confidence: 0.9,
    handedness: "Unknown",
    landmarks,
  };
}

describe("fingerSteeringTarget", () => {
  it("mirrors the horizontal fingertip position", () => {
    expect(fingerSteeringTarget(handWithTip(0.2, 0.4))).toEqual({
      x: 0.8,
      y: 0.4,
    });
  });

  it("uses fingertip movement rather than finger orientation", () => {
    const hand = handWithTip(0.75, 0.25);
    hand.landmarks[5] = { x: 0.9, y: 0.9, z: 0 };

    expect(fingerSteeringTarget(hand)).toEqual({ x: 0.25, y: 0.25 });
  });
});
