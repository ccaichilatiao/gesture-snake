import type {
  Direction,
  GameEvent,
  GameSnapshot,
  Point,
} from "./types";

const DIRECTION_VECTORS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITES: Record<Direction, Direction> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

interface SnakeGameOptions {
  columns?: number;
  rows?: number;
  initialLength?: number;
  initialSpeedMs?: number;
  minimumSpeedMs?: number;
  rng?: () => number;
}

export class SnakeGame {
  readonly columns: number;
  readonly rows: number;

  private readonly initialLength: number;
  private readonly initialSpeedMs: number;
  private readonly minimumSpeedMs: number;
  private readonly rng: () => number;

  private snake: Point[] = [];
  private previousSnake: Point[] = [];
  private food: Point = { x: 0, y: 0 };
  private direction: Direction = "right";
  private directionQueue: Direction[] = [];
  private score = 0;
  private speedMs = 0;
  private accumulatorMs = 0;
  private running = false;
  private gameOver = false;

  constructor(options: SnakeGameOptions = {}) {
    this.columns = options.columns ?? 24;
    this.rows = options.rows ?? 16;
    this.initialLength = options.initialLength ?? 4;
    this.initialSpeedMs = options.initialSpeedMs ?? 170;
    this.minimumSpeedMs = options.minimumSpeedMs ?? 88;
    this.rng = options.rng ?? Math.random;
    this.reset();
  }

  reset(): void {
    const centerX = Math.floor(this.columns / 2);
    const centerY = Math.floor(this.rows / 2);

    this.snake = Array.from({ length: this.initialLength }, (_, index) => ({
      x: centerX - index,
      y: centerY,
    }));
    this.previousSnake = this.snake.map((segment) => ({ ...segment }));
    this.direction = "right";
    this.directionQueue = [];
    this.score = 0;
    this.speedMs = this.initialSpeedMs;
    this.accumulatorMs = 0;
    this.running = false;
    this.gameOver = false;
    this.placeFood();
  }

  start(): void {
    if (this.gameOver) {
      this.reset();
    }
    this.running = true;
  }

  pause(): void {
    this.running = false;
  }

  resume(): void {
    if (!this.gameOver) {
      this.running = true;
    }
  }

  requestDirection(direction: Direction): boolean {
    if (this.gameOver) {
      return false;
    }

    const reference =
      this.directionQueue.length > 0
        ? this.directionQueue[this.directionQueue.length - 1]
        : this.direction;

    if (direction === reference || direction === OPPOSITES[reference]) {
      return false;
    }
    if (this.directionQueue.length >= 2) {
      return false;
    }

    this.directionQueue.push(direction);
    return true;
  }

  update(deltaMs: number): GameEvent[] {
    const events: GameEvent[] = [];
    if (!this.running || this.gameOver) {
      return events;
    }

    this.accumulatorMs += Math.max(0, Math.min(deltaMs, 250));
    while (this.accumulatorMs >= this.speedMs && !this.gameOver) {
      this.accumulatorMs -= this.speedMs;
      events.push(...this.step());
    }
    return events;
  }

  getSnapshot(): GameSnapshot {
    return {
      snake: this.snake.map((segment) => ({ ...segment })),
      previousSnake: this.previousSnake.map((segment) => ({ ...segment })),
      food: { ...this.food },
      direction: this.direction,
      score: this.score,
      running: this.running,
      gameOver: this.gameOver,
      tickProgress: Math.min(1, this.accumulatorMs / this.speedMs),
      speedMs: this.speedMs,
    };
  }

  private step(): GameEvent[] {
    const events: GameEvent[] = [];
    const queuedDirection = this.directionQueue.shift();
    if (
      queuedDirection &&
      queuedDirection !== OPPOSITES[this.direction]
    ) {
      this.direction = queuedDirection;
      events.push({ type: "turn", direction: this.direction });
    }

    this.previousSnake = this.snake.map((segment) => ({ ...segment }));
    const vector = DIRECTION_VECTORS[this.direction];
    const head = this.snake[0];
    const nextHead: Point = {
      x: head.x + vector.x,
      y: head.y + vector.y,
    };
    let wrapped = false;

    if (nextHead.x < 0) {
      nextHead.x = this.columns - 1;
      wrapped = true;
    } else if (nextHead.x >= this.columns) {
      nextHead.x = 0;
      wrapped = true;
    }
    if (nextHead.y < 0) {
      nextHead.y = this.rows - 1;
      wrapped = true;
    } else if (nextHead.y >= this.rows) {
      nextHead.y = 0;
      wrapped = true;
    }

    const willEat =
      nextHead.x === this.food.x && nextHead.y === this.food.y;
    const collisionBody = willEat ? this.snake : this.snake.slice(0, -1);

    const hitSelf = collisionBody.some(
      (segment) => segment.x === nextHead.x && segment.y === nextHead.y,
    );

    if (hitSelf) {
      this.running = false;
      this.gameOver = true;
      events.push({ type: "game-over", score: this.score });
      return events;
    }

    this.snake.unshift(nextHead);
    if (wrapped) {
      events.push({
        type: "wrap",
        direction: this.direction,
        x: nextHead.x,
        y: nextHead.y,
      });
    }
    if (!willEat) {
      this.snake.pop();
    } else {
      const eatenFood = { ...this.food };
      this.score += 1;
      this.speedMs = Math.max(
        this.minimumSpeedMs,
        this.initialSpeedMs - this.score * 3,
      );
      this.placeFood();
      events.push({ type: "eat", score: this.score, food: eatenFood });
    }

    return events;
  }

  private placeFood(): void {
    const occupied = new Set(
      this.snake.map((segment) => `${segment.x},${segment.y}`),
    );
    const available: Point[] = [];

    for (let y = 0; y < this.rows; y += 1) {
      for (let x = 0; x < this.columns; x += 1) {
        if (!occupied.has(`${x},${y}`)) {
          available.push({ x, y });
        }
      }
    }

    if (available.length === 0) {
      return;
    }

    const index = Math.min(
      available.length - 1,
      Math.floor(this.rng() * available.length),
    );
    this.food = available[index];
  }
}
