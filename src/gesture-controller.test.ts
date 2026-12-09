import { describe, expect, it } from "vitest";
import { GestureController } from "./gesture-controller";
import type { TrackedHand } from "./types";

function hand(id: number, x: number, y: number): TrackedHand {
  return {
    id,
    palm: { x, y },
    confidence: 0.95,
    handedness: "Unknown",
    landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 })),
  };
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
  });

  it("keeps the locked hand active outside the initial control zone", () => {
    const controller = new GestureController();
    controller.update([hand(1, 0.5, 0.5)], 0);
    controller.update([hand(1, 0.5, 0.5)], 600);

    let frame = controller.update([hand(1, 0.9, 0.7)], 700);
    frame = controller.update([hand(1, 0.9, 0.7)], 716);
    frame = controller.update([hand(1, 0.9, 0.7)], 732);
    frame = controller.update([hand(1, 0.9, 0.7)], 748);
    expect(frame.phase).toBe("active");
    expect(frame.controlHandId).toBe(1);
    expect(frame.outsideControlZone).toBe(true);
  });

  it("reports overlap when two hands are too close", () => {
    const controller = new GestureController();
    const primary = hand(1, 0.5, 0.5);
    controller.update([primary], 0);
    controller.update([primary], 600);

    const frame = controller.update(
      [hand(1, 0.5, 0.5), hand(2, 0.52, 0.5)],
      800,
    );

    expect(frame.overlap).toBe(true);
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
