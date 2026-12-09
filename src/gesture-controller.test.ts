import { describe, expect, it } from "vitest";
import { GestureController } from "./gesture-controller";
import type { Direction, TrackedHand } from "./types";

function hand(id: number, x: number, y: number): TrackedHand {
  return {
    id,
    palm: { x, y },
    confidence: 0.95,
    handedness: "Unknown",
    landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 })),
  };
}

function pointingHand(
  id: number,
  x: number,
  y: number,
  direction: Direction,
): TrackedHand {
  const base = hand(id, x, y);
  const rawPalmX = 1 - x;
  const offset = 0.12;
  const tip = {
    x:
      rawPalmX +
      (direction === "left" ? offset : direction === "right" ? -offset : 0),
    y:
      y +
      (direction === "down" ? offset : direction === "up" ? -offset : 0),
  };
  base.landmarks[5] = { x: rawPalmX, y, z: 0 };
  base.landmarks[8] = { ...tip, z: 0 };
  return base;
}

describe("GestureController", () => {
  it("locks the first stable hand after the hold duration", () => {
    const controller = new GestureController();
    const primary = hand(1, 0.5, 0.5);

    expect(controller.update([primary], 0).phase).toBe("locking");
    expect(controller.update([primary], 300).progress).toBeCloseTo(0.5);
    expect(controller.update([primary], 600).phase).toBe("active");
  });

  it("ignores a second hand while the control hand is active", () => {
    const controller = new GestureController();
    const primary = hand(1, 0.5, 0.5);
    controller.update([primary], 0);
    controller.update([primary], 600);

    const frame = controller.update(
      [hand(1, 0.5, 0.5), hand(2, 0.42, 0.5)],
      700,
    );

    expect(frame.controlHandId).toBe(1);
    expect(frame.hasSecondHand).toBe(true);
    expect(frame.direction).toBeNull();
  });

  it.each<Direction>(["up", "down", "left", "right"])(
    "turns when the index finger points %s",
    (direction) => {
      const controller = new GestureController();
      controller.update([hand(1, 0.5, 0.5)], 0);
      controller.update([hand(1, 0.5, 0.5)], 600);

      const finger = pointingHand(1, 0.5, 0.5, direction);
      controller.update([finger], 800);
      const frame = controller.update([finger], 880);
      expect(frame.direction).toBe(direction);
    },
  );

  it("freezes direction when two hands overlap", () => {
    const controller = new GestureController();
    const primary = hand(1, 0.5, 0.5);
    controller.update([primary], 0);
    controller.update([primary], 600);

    const frame = controller.update(
      [hand(1, 0.5, 0.5), hand(2, 0.52, 0.5)],
      800,
    );

    expect(frame.overlap).toBe(true);
    expect(frame.direction).toBeNull();
  });

  it("suspends and then requires an explicit new lock", () => {
    const controller = new GestureController();
    const primary = hand(1, 0.5, 0.5);
    controller.update([primary], 0);
    controller.update([primary], 600);

    expect(controller.update([], 900).phase).toBe("suspended");
    expect(controller.update([], 1_400).phase).toBe("relock");
    expect(controller.update([hand(2, 0.5, 0.5)], 1_400).phase).toBe(
      "locking",
    );
    expect(controller.update([hand(2, 0.5, 0.5)], 2_399).phase).toBe(
      "locking",
    );
    expect(controller.update([hand(2, 0.5, 0.5)], 2_400).phase).toBe(
      "active",
    );
  });
});
