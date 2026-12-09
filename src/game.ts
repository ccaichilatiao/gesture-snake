import type {
  Direction,
  FoodTarget,
  GameEvent,
  GameSnapshot,
  Point,
  TrailPoint,
} from "./types";

interface SnakeGameOptions {
  initialLength?: number;
  lengthPerFood?: number;
  maximumLength?: number;
  pointSpacing?: number;
  collisionDistance?: number;
  collisionGracePoints?: number;
  aspectRatio?: number;
  foodRadius?: number;
  rng?: () => number;
}

const WRAP_DISTANCE = 0.45;

export class SnakeGame {
  private readonly initialLength: number;
  private readonly lengthPerFood: number;
  private readonly maximumLength: number;
  private readonly pointSpacing: number;
  private readonly collisionDistance: number;
  private readonly collisionGracePoints: number;
  private readonly aspectRatio: number;
  private readonly foodRadius: number;
  private readonly rng: () => number;

  private trail: TrailPoint[] = [];
  private pathLength = 0;
  private targetLength: number;
  private food: FoodTarget = { x: 0.75, y: 0.5, radius: 0.035 };
  private score = 0;
  private running = false;
  private gameOver = false;

  constructor(options: SnakeGameOptions = {}) {
    this.initialLength = options.initialLength ?? 0.32;
    this.lengthPerFood = options.lengthPerFood ?? 0.06;
    this.maximumLength = options.maximumLength ?? 0.86;
    this.pointSpacing = options.pointSpacing ?? 0.0025;
    this.collisionDistance = options.collisionDistance ?? 0.018;
    this.collisionGracePoints = options.collisionGracePoints ?? 20;
    this.aspectRatio = options.aspectRatio ?? 1.5;
    this.foodRadius = options.foodRadius ?? 0.035;
    this.rng = options.rng ?? Math.random;
    this.targetLength = this.initialLength;
    this.placeFood();
  }

  start(tip: Point): void {
    this.score = 0;
    this.targetLength = this.initialLength;
    this.pathLength = 0;
    this.gameOver = false;
    this.running = true;
    this.seedTrail(tip);
    this.placeFood();
  }

  pause(): void {
    this.running = false;
  }

  resume(): void {
    if (!this.gameOver) {
      this.running = true;
    }
  }

  reset(): void {
    this.trail = [];
    this.pathLength = 0;
    this.score = 0;
    this.targetLength = this.initialLength;
    this.running = false;
    this.gameOver = false;
    this.placeFood();
  }

  update(tip: Point): GameEvent[] {
    if (!this.running || this.gameOver) {
      return [];
    }

    const events: GameEvent[] = [];
    const head = this.trail[this.trail.length - 1];
    if (!head) {
      this.seedTrail(tip);
      return events;
    }

    const wrapped =
      Math.abs(tip.x - head.x) > WRAP_DISTANCE ||
      Math.abs(tip.y - head.y) > WRAP_DISTANCE;
    const distance = this.distance(tip, head);

    if (!wrapped && distance < this.pointSpacing) {
      return this.checkFood(tip, events);
    }

    if (!wrapped && this.collidesWithTrail(tip)) {
      this.running = false;
      this.gameOver = true;
      events.push({ type: "game-over", score: this.score });
      return events;
    }

    this.trail.push({ ...tip, breakBefore: wrapped });
    if (wrapped) {
      events.push({
        type: "wrap",
        direction: this.wrapDirection(head, tip),
        x: tip.x,
        y: tip.y,
      });
    } else {
      this.pathLength += distance;
    }
    this.trimTrail();

    return this.checkFood(tip, events);
  }

  getSnapshot(): GameSnapshot {
    return {
      trail: this.trail.map((point) => ({ ...point })),
      food: { ...this.food },
      score: this.score,
      running: this.running,
      gameOver: this.gameOver,
      targetLength: this.targetLength,
    };
  }

  private seedTrail(tip: Point): void {
    const pointCount = 22;
    this.trail = Array.from({ length: pointCount }, (_, index) => {
      const progress = 1 - index / (pointCount - 1);
      return {
        x: Math.min(0.98, tip.x + progress * 0.032),
        y: Math.min(0.98, tip.y + progress * 0.085),
        breakBefore: index === 0,
      };
    });
    this.pathLength = 0;
    for (let index = 1; index < this.trail.length; index += 1) {
      this.pathLength += this.distance(
        this.trail[index - 1],
        this.trail[index],
      );
    }
    this.trimTrail();
  }

  private trimTrail(): void {
    while (this.pathLength > this.targetLength && this.trail.length > 3) {
      const first = this.trail.shift();
      const next = this.trail[0];
      if (first && next && !next.breakBefore) {
        this.pathLength -= this.distance(first, next);
      }
    }
  }

  private checkFood(tip: Point, events: GameEvent[]): GameEvent[] {
    if (this.distance(tip, this.food) > this.food.radius * 0.9) {
      return events;
    }

    const eatenFood = { ...this.food };
    this.score += 1;
    this.targetLength = Math.min(
      this.maximumLength,
      this.targetLength + this.lengthPerFood,
    );
    this.placeFood();
    events.push({ type: "eat", score: this.score, food: eatenFood });
    return events;
  }

  private placeFood(): void {
    let candidate = { x: 0.72, y: 0.35 };
    const head = this.trail[this.trail.length - 1];

    for (let attempt = 0; attempt < 24; attempt += 1) {
      candidate = {
        x: 0.1 + this.rng() * 0.8,
        y: 0.1 + this.rng() * 0.8,
      };
      if (!head || this.distance(candidate, head) > 0.16) {
        break;
      }
    }

    this.food = { ...candidate, radius: this.foodRadius };
  }

  private collidesWithTrail(point: Point): boolean {
    const end = Math.max(0, this.trail.length - this.collisionGracePoints);
    for (let index = 0; index < end; index += 1) {
      if (this.distance(point, this.trail[index]) < this.collisionDistance) {
        return true;
      }
    }
    return false;
  }

  private distance(left: Point, right: Point): number {
    return Math.hypot(
      (left.x - right.x) * this.aspectRatio,
      left.y - right.y,
    );
  }

  private wrapDirection(from: Point, to: Point): Direction {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (Math.abs(dx) > Math.abs(dy)) {
      return dx > 0 ? "right" : "left";
    }
    return dy > 0 ? "down" : "up";
  }
}
