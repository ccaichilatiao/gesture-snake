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
  initialSpeed?: number;
  speedPerFood?: number;
  maximumSpeed?: number;
  collisionDistance?: number;
  collisionGracePoints?: number;
  aspectRatio?: number;
  foodRadius?: number;
  rng?: () => number;
}

const JOYSTICK_DEAD_ZONE = 0.075;
const MAX_TARGET_TURN = (100 * Math.PI) / 180;
const MAX_TURN_RATE = 2.35;

function wrapUnit(value: number): number {
  const wrapped = value % 1;
  return wrapped < 0 ? wrapped + 1 : wrapped;
}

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
  private readonly rng: () => number;

  private trail: TrailPoint[] = [];
  private headPoint: Point = { x: 0.5, y: 0.55 };
  private pathLength = 0;
  private targetLength: number;
  private food: FoodTarget = { x: 0.75, y: 0.5, radius: 0.014 };
  private score = 0;
  private speed: number;
  private headingAngle = 0;
  private reverseBlocked = false;
  private running = false;
  private gameOver = false;

  constructor(options: SnakeGameOptions = {}) {
    this.initialLength = options.initialLength ?? 0.32;
    this.lengthPerFood = options.lengthPerFood ?? 0.06;
    this.maximumLength = options.maximumLength ?? 0.86;
    this.initialSpeed = options.initialSpeed ?? 0.12;
    this.speedPerFood = options.speedPerFood ?? 0.012;
    this.maximumSpeed = options.maximumSpeed ?? 0.29;
    this.collisionDistance = options.collisionDistance ?? 0.018;
    this.collisionGracePoints = options.collisionGracePoints ?? 20;
    this.aspectRatio = options.aspectRatio ?? 1.5;
    this.foodRadius = options.foodRadius ?? 0.014;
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
    this.reverseBlocked = false;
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
    this.reverseBlocked = false;
    this.placeFood();
  }

  update(deltaMs: number, target: Point | null): GameEvent[] {
    if (!this.running || this.gameOver) {
      return [];
    }

    const events: GameEvent[] = [];
    const deltaSeconds = clamp(deltaMs, 0, 50) / 1_000;
    const desiredAngle = this.directionAngle(target);

    if (desiredAngle !== null) {
      const desiredTurn = normalizeAngle(desiredAngle - this.headingAngle);
      if (Math.abs(desiredTurn) <= MAX_TARGET_TURN) {
        this.reverseBlocked = false;
        const maximumTurnStep = MAX_TURN_RATE * deltaSeconds;
        this.headingAngle += clamp(
          desiredTurn,
          -maximumTurnStep,
          maximumTurnStep,
        );
      } else {
        this.reverseBlocked = true;
      }
    } else {
      this.reverseBlocked = false;
    }

    const travel = this.speed * deltaSeconds;
    const rawX =
      this.headPoint.x +
      (Math.cos(this.headingAngle) * travel) / this.aspectRatio;
    const rawY =
      this.headPoint.y + Math.sin(this.headingAngle) * travel;
    const wrapped = rawX < 0 || rawX > 1 || rawY < 0 || rawY > 1;
    const nextHead = {
      x: wrapUnit(rawX),
      y: wrapUnit(rawY),
    };

    if (!wrapped && this.collidesWithTrail(nextHead)) {
      this.running = false;
      this.gameOver = true;
      events.push({ type: "game-over", score: this.score });
      return events;
    }

    const previousHead = this.headPoint;
    this.headPoint = nextHead;
    this.trail.push({ ...nextHead, breakBefore: wrapped });
    if (!wrapped) {
      this.pathLength += this.distance(previousHead, nextHead);
    } else {
      events.push({
        type: "wrap",
        direction: this.wrapDirection(previousHead, nextHead),
        x: nextHead.x,
        y: nextHead.y,
      });
    }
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
      reverseBlocked: this.reverseBlocked,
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
        x: wrapUnit(
          head.x - (Math.cos(angle) * distanceBehind) / this.aspectRatio,
        ),
        y: wrapUnit(head.y - Math.sin(angle) * distanceBehind),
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
    if (this.distance(head, this.food) > this.food.radius * 1.15) {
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
    let candidate = { x: 0.75, y: 0.5 };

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
