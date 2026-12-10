import { describe, expect, it } from "vitest";
import { resolveSteeringInput } from "./input-router";

describe("resolveSteeringInput", () => {
  it("lets keyboard override gesture while a key is held", () => {
    const result = resolveSteeringInput(
      { x: 0.8, y: 0.5 },
      { x: 0.2, y: 0.5 },
      "gesture",
    );

    expect(result.source).toBe("keyboard");
    expect(result.target).toEqual({ x: 0.8, y: 0.5 });
  });

  it("returns to gesture input after keyboard keys are released", () => {
    const result = resolveSteeringInput(
      null,
      { x: 0.4, y: 0.2 },
      "keyboard",
    );

    expect(result.source).toBe("gesture");
    expect(result.target).toEqual({ x: 0.4, y: 0.2 });
  });

  it("keeps the last source when no new input is available", () => {
    const result = resolveSteeringInput(null, null, "keyboard");

    expect(result.source).toBe("keyboard");
    expect(result.target).toBeNull();
  });
});
