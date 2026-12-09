import { describe, expect, it } from "vitest";
import { fingerSteeringTarget } from "./finger-steering";
import type { TrackedHand } from "./types";

function pointingHand(
  mirroredDirection: { x: number; y: number },
): TrackedHand {
  const landmarks = Array.from({ length: 21 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
  }));
  landmarks[5] = { x: 0.5, y: 0.5, z: 0 };
  landmarks[8] = {
    x: 0.5 - mirroredDirection.x * 0.1,
    y: 0.5 + mirroredDirection.y * 0.1,
    z: 0,
  };
  return {
    id: 1,
    palm: { x: 0.5, y: 0.5 },
    confidence: 0.9,
    handedness: "Unknown",
    landmarks,
  };
}

describe("fingerSteeringTarget", () => {
  it.each([
    ["up", { x: 0, y: -1 }],
    ["down", { x: 0, y: 1 }],
    ["left", { x: -1, y: 0 }],
    ["right", { x: 1, y: 0 }],
  ])("maps an index finger pointing %s", (_label, direction) => {
    const target = fingerSteeringTarget(pointingHand(direction));

    expect(Math.sign((target?.x ?? 0.5) - 0.5)).toBe(
      Math.sign(direction.x),
    );
    expect(Math.sign((target?.y ?? 0.5) - 0.5)).toBe(
      Math.sign(direction.y),
    );
  });
});
