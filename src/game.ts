import type {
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
  initialSpeed?: number;
  speedPerFood?: number;
  maximumSpeed?: number;
  collisionDistance?: number;
  collisionGracePoints?: number;
  aspectRatio?: number;
  foodRadius?: number;
  headRadius?: number;
  rng?: () => number;
}

export const DEFAULT_INITIAL_SPEED = 0.352;

const JOYSTICK_DEAD_ZONE = 0.03;
const MAX_TURN_RATE = 6.2;
const TURN_COLLISION_GRACE_MS = 700;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function normalizeAngle(angle: number): number {
  let normalized = angle;
  while (normalized > Math.PI) {
    normalized -= Math.PI * 2;
  }
  while (normalized < -Math.PI) {
    normalized += Math.PI * 2;
  }
  return normalized;
}

export class SnakeGame {
  private readonly initialLength: number;
  private readonly lengthPerFood: number;
  private readonly maximumLength: number;
  private readonly initialSpeed: number;
  private readonly speedPerFood: number;
  private readonly maximumSpeed: number;
  private readonly collisionDistance: number;
  private readonly collisionGracePoints: number;
  private aspectRatio: number;
  private readonly foodRadius: number;
  private readonly headRadius: number;
  private readonly rng: () => number;

  private trail: TrailPoint[] = [];
  private headPoint: Point = { x: 0.5, y: 0.55 };
  private pathLength = 0;
  private targetLength: number;
  private food: FoodTarget = { x: 0.75, y: 0.5, radius: 0.014 };
  private score = 0;
  private speed: number;
  private headingAngle = 0;
  private elapsedMs = 0;
  private collisionGraceUntil = 0;
  private running = false;
  private gameOver = false;

  constructor(options: SnakeGameOptions = {}) {
    this.initialLength = options.initialLength ?? 0.32;
    this.lengthPerFood = options.lengthPerFood ?? 0.06;
    this.maximumLength = options.maximumLength ?? 0.86;
    this.initialSpeed = options.initialSpeed ?? DEFAULT_INITIAL_SPEED;
    this.speedPerFood = options.speedPerFood ?? 0.0192;
    this.maximumSpeed = options.maximumSpeed ?? 0.544;
    this.collisionDistance = options.collisionDistance ?? 0.018;
    this.collisionGracePoints = options.collisionGracePoints ?? 20;
    this.aspectRatio = options.aspectRatio ?? 1.5;
    this.foodRadius = options.foodRadius ?? 0.014;
    this.headRadius = options.headRadius ?? 0.012;
    this.rng = options.rng ?? Math.random;
    this.targetLength = this.initialLength;
    this.speed = this.initialSpeed;
    this.placeFood();
  }

  start(target: Point | null): void {
    this.score = 0;
    this.targetLength = this.initialLength;
    this.speed = this.initialSpeed;
    this.pathLength = 0;
    this.gameOver = false;
    this.running = true;
    this.headingAngle = this.directionAngle(target) ?? 0;
    this.elapsedMs = 0;
    this.collisionGraceUntil = 0;
    this.seedTrail({ x: 0.5, y: 0.55 }, this.headingAngle);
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
    this.headPoint = { x: 0.5, y: 0.55 };
    this.pathLength = 0;
    this.score = 0;
    this.speed = this.initialSpeed;
    this.targetLength = this.initialLength;
    this.running = false;
    this.gameOver = false;
    this.elapsedMs = 0;
    this.collisionGraceUntil = 0;
    this.placeFood();
  }

  update(deltaMs: number, target: Point | null): GameEvent[] {
    if (!this.running || this.gameOver) {
      return [];
    }

    const events: GameEvent[] = [];
    const deltaSeconds = clamp(deltaMs, 0, 50) / 1_000;
    this.elapsedMs += deltaMs;
    const desiredAngle = this.directionAngle(target);

    if (desiredAngle !== null) {
      const desiredTurn = normalizeAngle(desiredAngle - this.headingAngle);
      if (Math.abs(desiredTurn) > Math.PI * 0.62) {
        this.collisionGraceUntil = Math.max(
          this.collisionGraceUntil,
          this.elapsedMs + TURN_COLLISION_GRACE_MS,
        );
      }
      const maximumTurnStep = MAX_TURN_RATE * deltaSeconds;
      this.headingAngle += clamp(
        desiredTurn,
        -maximumTurnStep,
        maximumTurnStep,
      );
    }

    const travel = this.speed * deltaSeconds;
    const rawX =
      this.headPoint.x +
      (Math.cos(this.headingAngle) * travel) / this.aspectRatio;
    const rawY =
      this.headPoint.y + Math.sin(this.headingAngle) * travel;
    const hitEdge = rawX < 0 || rawX > 1 || rawY < 0 || rawY > 1;

    if (hitEdge) {
      this.running = false;
      this.gameOver = true;
      events.push({ type: "game-over", score: this.score });
      return events;
    }

    const nextHead = {
      x: rawX,
      y: rawY,
    };

    if (
      this.elapsedMs >= this.collisionGraceUntil &&
      this.collidesWithTrail(nextHead)
    ) {
      this.running = false;
      this.gameOver = true;
      events.push({ type: "game-over", score: this.score });
      return events;
    }

    const previousHead = this.headPoint;
    this.headPoint = nextHead;
    this.trail.push({ ...nextHead, breakBefore: false });
    this.pathLength += this.distance(previousHead, nextHead);
    this.trimTrail();

    return this.checkFood(this.headPoint, events);
  }

  getSnapshot(): GameSnapshot {
    return {
      trail: this.trail.map((point) => ({ ...point })),
      food: { ...this.food },
      score: this.score,
      running: this.running,
      gameOver: this.gameOver,
      targetLength: this.targetLength,
      speed: this.speed,
    };
  }

  setAspectRatio(aspectRatio: number): void {
    if (Number.isFinite(aspectRatio) && aspectRatio > 0.2) {
      this.aspectRatio = aspectRatio;
    }
  }

  private directionAngle(target: Point | null): number | null {
    if (!target) {
      return null;
    }
    const offsetX = (target.x - 0.5) * this.aspectRatio;
    const offsetY = target.y - 0.5;
    if (Math.hypot(offsetX, offsetY) < JOYSTICK_DEAD_ZONE) {
      return null;
    }
    return Math.atan2(offsetY, offsetX);
  }

  private seedTrail(head: Point, angle: number): void {
    this.headPoint = { ...head };
    const pointCount = 24;
    this.trail = Array.from({ length: pointCount }, (_, index) => {
      const distanceBehind = 0.09 * (1 - index / (pointCount - 1));
      return {
        x: clamp(
          head.x - (Math.cos(angle) * distanceBehind) / this.aspectRatio,
          0.01,
          0.99,
        ),
        y: clamp(
          head.y - Math.sin(angle) * distanceBehind,
          0.01,
          0.99,
        ),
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

  private checkFood(head: Point, events: GameEvent[]): GameEvent[] {
    if (
      this.distance(head, this.food) >
      this.food.radius + this.headRadius
    ) {
      return events;
    }

    const eatenFood = { ...this.food };
    this.score += 1;
    this.targetLength = Math.min(
      this.maximumLength,
      this.targetLength + this.lengthPerFood,
    );
    this.speed = Math.min(
      this.maximumSpeed,
      this.initialSpeed + this.score * this.speedPerFood,
    );
    this.placeFood();
    events.push({ type: "eat", score: this.score, food: eatenFood });
    return events;
  }

  private placeFood(): void {
    const head = this.trail[this.trail.length - 1];
    let candidate = { x: 0.5, y: 0.35 };
    let found = false;

    for (let attempt = 0; attempt < 48; attempt += 1) {
      candidate = {
        x: 0.08 + this.rng() * 0.84,
        y: 0.14 + this.rng() * 0.62,
      };
      if (this.isFoodPositionClear(candidate, head)) {
        found = true;
        break;
      }
    }

    if (!found) {
      for (let y = 0.2; y <= 0.72; y += 0.08) {
        for (let x = 0.12; x <= 0.88; x += 0.08) {
          candidate = { x, y };
          if (this.isFoodPositionClear(candidate, head)) {
            found = true;
            break;
          }
        }
        if (found) {
          break;
        }
      }
    }

    this.food = { ...candidate, radius: this.foodRadius };
  }

  private isFoodPositionClear(
    candidate: Point,
    head: Point | undefined,
  ): boolean {
    if (head && this.distance(candidate, head) < 0.14) {
      return false;
    }
    return this.trail.every(
      (point) => this.distance(candidate, point) > 0.045,
    );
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
}
