import { describe, expect, it } from "vitest";
import { SnakeGame } from "./game";

describe("SnakeGame", () => {
  it("ignores direct reversal", () => {
    const game = new SnakeGame();
    game.start();

    expect(game.requestDirection("left")).toBe(false);
    expect(game.getSnapshot().direction).toBe("right");
  });

  it("accepts at most two queued turns", () => {
    const game = new SnakeGame();
    game.start();

    expect(game.requestDirection("up")).toBe(true);
    expect(game.requestDirection("left")).toBe(true);
    expect(game.requestDirection("down")).toBe(false);
  });

  it("waits for a tick before applying a queued turn", () => {
    const game = new SnakeGame({ initialSpeedMs: 100 });
    game.start();
    game.requestDirection("up");

    expect(game.getSnapshot().direction).toBe("right");
    game.update(100);
    expect(game.getSnapshot().direction).toBe("up");
  });

  it("pauses game movement", () => {
    const game = new SnakeGame({ initialSpeedMs: 100 });
    game.start();
    const before = game.getSnapshot().snake[0];
    game.pause();
    game.update(500);
    const after = game.getSnapshot().snake[0];

    expect(after).toEqual(before);
  });

  it("wraps across the right edge to the same row on the left", () => {
    const game = new SnakeGame({
      columns: 6,
      rows: 6,
      initialLength: 2,
      initialSpeedMs: 50,
      rng: () => 0,
    });
    game.start();

    const events = game.update(150);
    const snapshot = game.getSnapshot();

    expect(events.some((event) => event.type === "wrap")).toBe(true);
    expect(snapshot.snake[0]).toEqual({ x: 0, y: 3 });
    expect(snapshot.gameOver).toBe(false);
  });

  it("wraps across the top edge to the same column at the bottom", () => {
    const game = new SnakeGame({
      columns: 10,
      rows: 4,
      initialLength: 2,
      initialSpeedMs: 50,
      rng: () => 0,
    });
    game.start();
    game.requestDirection("up");

    game.update(150);
    const snapshot = game.getSnapshot();

    expect(snapshot.snake[0]).toEqual({ x: 5, y: 3 });
    expect(snapshot.gameOver).toBe(false);
  });
});
