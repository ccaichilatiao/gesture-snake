import { describe, expect, it } from "vitest";
import { DEFAULT_INITIAL_SPEED, SnakeGame } from "./game";

function advance(
  game: SnakeGame,
  target: { x: number; y: number } | null,
  milliseconds: number,
): void {
  const frames = Math.ceil(milliseconds / 16);
  for (let index = 0; index < frames; index += 1) {
    game.update(16, target);
  }
}

describe("SnakeGame", () => {
  it("moves automatically at its own speed", () => {
    const game = new SnakeGame({ rng: () => 0.5 });
    game.start({ x: 0.8, y: 0.5 });
    const before = game.getSnapshot().trail.at(-1);
    advance(game, null, 160);
    const after = game.getSnapshot().trail.at(-1);

    expect(before).toMatchObject({ x: 0.5, y: 0.55 });
    expect(after?.x).toBeGreaterThan(before?.x ?? 1);
    expect(game.getSnapshot().speed).toBeCloseTo(DEFAULT_INITIAL_SPEED);
  });

  it("smoothly turns toward the new fingertip direction", () => {
    const game = new SnakeGame({ rng: () => 0.5 });
    game.start({ x: 0.8, y: 0.5 });
    advance(game, null, 240);
    const beforeTurn = game.getSnapshot().trail.at(-1);
    advance(game, { x: 0.2, y: 0.5 }, 800);
    const snapshot = game.getSnapshot();
    const afterTurn = snapshot.trail.at(-1);

    expect(snapshot.gameOver).toBe(false);
    expect(Math.abs((afterTurn?.y ?? 0.55) - (beforeTurn?.y ?? 0.55))).toBeGreaterThan(
      0.05,
    );
  });

  it("increases length and speed after eating", () => {
    let index = 0;
    const randomPairs = [0.8125, 0.5];
    const game = new SnakeGame({
      rng: () => randomPairs[index++ % randomPairs.length],
      collisionGracePoints: 60,
    });
    const food = game.getSnapshot().food;
    const offsetX = food.x - 0.5;
    const offsetY = food.y - 0.55;
    const target = {
      x: 0.5 + offsetX * 0.6,
      y: 0.5 + offsetY * 0.6,
    };
    game.start(target);
    const initialSpeed = game.getSnapshot().speed;
    let eatingDistance = Infinity;
    for (
      let frame = 0;
      frame < 240 && game.getSnapshot().score === 0;
      frame += 1
    ) {
      const foodBeforeUpdate = game.getSnapshot().food;
      const events = game.update(16, target);
      if (events.some((event) => event.type === "eat")) {
        const head = game.getSnapshot().trail.at(-1);
        if (head) {
          eatingDistance = Math.hypot(
            (head.x - foodBeforeUpdate.x) * 1.5,
            head.y - foodBeforeUpdate.y,
          );
        }
      }
    }

    const snapshot = game.getSnapshot();
    expect(snapshot.score).toBe(1);
    expect(snapshot.targetLength).toBeGreaterThan(0.32);
    expect(snapshot.speed).toBeGreaterThan(initialSpeed);
    expect(eatingDistance).toBeGreaterThan(0.014);
    expect(eatingDistance).toBeLessThanOrEqual(0.027);
  });

  it("pauses and resumes without moving while paused", () => {
    const game = new SnakeGame({ rng: () => 0.5 });
    game.start({ x: 0.8, y: 0.5 });
    const before = game.getSnapshot().trail.at(-1);
    game.pause();
    advance(game, { x: 0.8, y: 0.5 }, 160);
    expect(game.getSnapshot().trail.at(-1)).toEqual(before);

    game.resume();
    advance(game, { x: 0.8, y: 0.5 }, 160);
    expect(game.getSnapshot().trail.at(-1)?.x).toBeGreaterThan(
      before?.x ?? 1,
    );
  });

  it("ends the round instead of crossing the screen edge", () => {
    const game = new SnakeGame({ rng: () => 0.5, initialSpeed: 0.24 });
    game.start({ x: 0.8, y: 0.5 });

    for (let frame = 0; frame < 240 && !game.getSnapshot().gameOver; frame += 1) {
      game.update(16, { x: 0.8, y: 0.5 });
    }

    expect(game.getSnapshot().gameOver).toBe(true);
    expect(
      game.getSnapshot().trail.every(
        (point) => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1,
      ),
    ).toBe(true);
  });

  it("keeps the reward in a visible area away from the snake", () => {
    const game = new SnakeGame({ rng: () => 0.5 });
    game.start({ x: 0.8, y: 0.5 });
    const snapshot = game.getSnapshot();

    expect(snapshot.food.x).toBeGreaterThanOrEqual(0.08);
    expect(snapshot.food.x).toBeLessThanOrEqual(0.92);
    expect(snapshot.food.y).toBeGreaterThanOrEqual(0.14);
    expect(snapshot.food.y).toBeLessThanOrEqual(0.76);
    expect(
      snapshot.trail.every(
        (point) => Math.hypot(
          (point.x - snapshot.food.x) * 1.5,
          point.y - snapshot.food.y,
        ) > 0.045,
      ),
    ).toBe(true);
  });
});
