import { describe, expect, it } from "vitest";
import { SnakeGame } from "./game";

describe("SnakeGame", () => {
  it("uses the fingertip as the newest trail point", () => {
    const game = new SnakeGame({ rng: () => 0.5 });
    game.start({ x: 0.5, y: 0.4 });
    const snapshot = game.getSnapshot();

    expect(snapshot.trail.at(-1)).toMatchObject({ x: 0.5, y: 0.4 });
    expect(snapshot.trail.length).toBeGreaterThan(3);
  });

  it("follows a moving fingertip", () => {
    const game = new SnakeGame({ rng: () => 0.5 });
    game.start({ x: 0.3, y: 0.4 });
    game.update({ x: 0.32, y: 0.4 });

    expect(game.getSnapshot().trail.at(-1)).toMatchObject({
      x: 0.32,
      y: 0.4,
    });
  });

  it("eats food, scores, and grows", () => {
    const game = new SnakeGame({
      pointSpacing: 0.001,
      collisionGracePoints: 100,
      rng: () => 0.5,
    });
    game.start({ x: 0.5, y: 0.5 });
    const food = game.getSnapshot().food;
    const before = game.getSnapshot().targetLength;
    const events = game.update({ x: food.x, y: food.y });
    const after = game.getSnapshot();

    expect(events.some((event) => event.type === "eat")).toBe(true);
    expect(after.score).toBe(1);
    expect(after.targetLength).toBeGreaterThan(before);
  });

  it("marks a new trail run when the fingertip crosses opposite edges", () => {
    const game = new SnakeGame({ rng: () => 0.5 });
    game.start({ x: 0.02, y: 0.4 });
    const events = game.update({ x: 0.98, y: 0.4 });
    const snapshot = game.getSnapshot();

    expect(events.some((event) => event.type === "wrap")).toBe(true);
    expect(snapshot.trail.at(-1)?.breakBefore).toBe(true);
  });

  it("pauses and resumes the round", () => {
    const game = new SnakeGame({ rng: () => 0.5 });
    game.start({ x: 0.5, y: 0.5 });
    game.pause();
    const before = game.getSnapshot().trail.at(-1);
    game.update({ x: 0.62, y: 0.5 });
    expect(game.getSnapshot().trail.at(-1)).toEqual(before);

    game.resume();
    game.update({ x: 0.62, y: 0.5 });
    expect(game.getSnapshot().trail.at(-1)).toMatchObject({
      x: 0.62,
      y: 0.5,
    });
  });
});
