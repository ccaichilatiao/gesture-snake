import { describe, expect, it } from "vitest";
import { fingerTipToBoard } from "./pointer-mapper";

describe("fingerTipToBoard", () => {
  it("maps the camera center to the board center", () => {
    expect(fingerTipToBoard({ x: 0.5, y: 0.5 })).toEqual({
      x: 0.5,
      y: 0.5,
    });
  });

  it("continues from the opposite edge when crossing the pointer range", () => {
    const before = fingerTipToBoard({ x: 0.85, y: 0.5 });
    const after = fingerTipToBoard({ x: 0.86, y: 0.5 });

    expect(before.x).toBeGreaterThan(0.95);
    expect(after.x).toBeLessThan(0.05);
  });

  it("wraps the vertical pointer in the same way", () => {
    const before = fingerTipToBoard({ x: 0.5, y: 0.14 });
    const after = fingerTipToBoard({ x: 0.5, y: 0.13 });

    expect(before.y).toBeLessThan(0.05);
    expect(after.y).toBeGreaterThan(0.95);
  });
});
