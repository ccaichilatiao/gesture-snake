import type {
  FoodTarget,
  GameEvent,
  GameSnapshot,
  GestureFrame,
  Point,
  TrailPoint,
} from "./types";

interface Board {
  x: number;
  y: number;
  width: number;
  height: number;
  unit: number;
}

interface Particle {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface RenderOptions {
  state: string;
  gesture: GestureFrame;
  timestamp: number;
  deltaMs: number;
}

const SNAKE_HEAD = "#d5ff58";
const SNAKE_MID = "#75f5bd";
const SNAKE_TAIL = "#4ee7e5";
const FOOD = "#ffae42";

export class GameRenderer {
  private readonly context: CanvasRenderingContext2D;
  private readonly background = document.createElement("canvas");
  private readonly backgroundContext: CanvasRenderingContext2D;
  private readonly particles: Particle[] = [];
  private width = 1;
  private height = 1;
  private dpr = 1;
  private lastBoard: Board | null = null;
  private shakeUntil = 0;
  private shakeStrength = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    const backgroundContext = this.background.getContext("2d");
    if (!context || !backgroundContext) {
      throw new Error("无法创建游戏画布。");
    }
    this.context = context;
    this.backgroundContext = backgroundContext;
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio, 1.5);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.background.width = this.canvas.width;
    this.background.height = this.canvas.height;
    this.paintBackground();
  }

  emit(event: GameEvent, now: number): void {
    if (!this.lastBoard) {
      return;
    }
    const board = this.lastBoard;

    if (event.type === "eat") {
      this.spawnBurst(
        this.toBoard(board, event.food),
        22,
        [SNAKE_HEAD, FOOD, "#ffffff"],
        2.1,
      );
    } else if (event.type === "wrap") {
      this.spawnBurst(
        this.toBoard(board, event),
        14,
        [SNAKE_TAIL, SNAKE_HEAD, "#ffffff"],
        2.2,
      );
    } else if (event.type === "game-over") {
      this.spawnBurst(
        {
          x: board.x + board.width / 2,
          y: board.y + board.height / 2,
        },
        44,
        [FOOD, "#ff6f59", "#ffffff"],
        3.4,
      );
      this.shakeUntil = now + 320;
      this.shakeStrength = 8;
    }
  }

  render(snapshot: GameSnapshot, options: RenderOptions): void {
    const { context } = this;
    const now = options.timestamp;

    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    context.clearRect(0, 0, this.width, this.height);

    let shakeX = 0;
    let shakeY = 0;
    if (now < this.shakeUntil) {
      const remaining = (this.shakeUntil - now) / 320;
      shakeX = (Math.random() - 0.5) * this.shakeStrength * remaining;
      shakeY = (Math.random() - 0.5) * this.shakeStrength * remaining;
    }

    context.save();
    context.translate(shakeX, shakeY);
    context.drawImage(
      this.background,
      0,
      0,
      this.background.width,
      this.background.height,
      0,
      0,
      this.width,
      this.height,
    );

    this.drawAmbientOrbit(now);
    if (
      options.state === "attract" ||
      options.state === "waiting" ||
      options.state === "loading"
    ) {
      this.drawIdleSnake(now);
    } else {
      const board = this.createBoard();
      this.lastBoard = board;
      this.drawBoard(snapshot, board, now);
      this.drawSnake(snapshot.trail, board, now);
    }

    this.updateAndDrawParticles(options.deltaMs);
    context.restore();
  }

  private paintBackground(): void {
    const context = this.backgroundContext;
    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const base = context.createLinearGradient(0, 0, this.width, this.height);
    base.addColorStop(0, "#06110f");
    base.addColorStop(0.58, "#091916");
    base.addColorStop(1, "#07100f");
    context.fillStyle = base;
    context.fillRect(0, 0, this.width, this.height);

    const glow = context.createRadialGradient(
      this.width * 0.78,
      this.height * 0.35,
      0,
      this.width * 0.78,
      this.height * 0.35,
      this.width * 0.55,
    );
    glow.addColorStop(0, "rgba(110, 255, 192, 0.09)");
    glow.addColorStop(0.45, "rgba(36, 120, 100, 0.035)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, this.width, this.height);

    context.strokeStyle = "rgba(159, 229, 207, 0.035)";
    context.lineWidth = 1;
    for (let x = 0; x < this.width; x += 54) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, this.height);
      context.stroke();
    }
    for (let y = 0; y < this.height; y += 54) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(this.width, y);
      context.stroke();
    }

    const vignette = context.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      this.height * 0.12,
      this.width * 0.5,
      this.height * 0.5,
      this.width * 0.72,
    );
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, "rgba(0, 0, 0, 0.46)");
    context.fillStyle = vignette;
    context.fillRect(0, 0, this.width, this.height);
  }

  private drawAmbientOrbit(now: number): void {
    const context = this.context;
    const centerX = this.width * 0.76;
    const centerY = this.height * 0.45;

    context.save();
    context.strokeStyle = "rgba(105, 238, 202, 0.08)";
    context.lineWidth = 1;
    for (let index = 0; index < 3; index += 1) {
      context.beginPath();
      context.arc(
        centerX,
        centerY,
        Math.min(this.width, this.height) * (0.28 + index * 0.115),
        0,
        Math.PI * 2,
      );
      context.stroke();
    }

    const angle = now * 0.00014;
    context.fillStyle = "rgba(200, 255, 77, 0.42)";
    context.beginPath();
    context.arc(
      centerX + Math.cos(angle) * this.width * 0.28,
      centerY + Math.sin(angle) * this.width * 0.28,
      3,
      0,
      Math.PI * 2,
    );
    context.fill();
    context.restore();
  }

  private drawIdleSnake(now: number): void {
    const context = this.context;
    const points: Point[] = [];
    const amplitude = Math.min(64, this.height * 0.075);

    for (let index = 0; index < 19; index += 1) {
      const progress = index / 18;
      points.push({
        x:
          this.width * 0.56 +
          progress * this.width * 0.36 +
          Math.sin(progress * Math.PI * 2 + now * 0.001) * 18,
        y:
          this.height * 0.56 +
          Math.sin(progress * Math.PI * 2.15 + now * 0.0008) * amplitude,
      });
    }

    this.strokeSnakePath(points, 23, true);
    const head = points[0];
    const next = points[1];
    this.drawHead(
      head,
      Math.atan2(head.y - next.y, head.x - next.x),
      25,
      now,
    );

    this.drawFood(
      { x: 0.91, y: 0.28, radius: 0.035 },
      this.createBoard(),
      0.9 + Math.sin(now * 0.003) * 0.1,
      now,
    );

    context.save();
    context.globalAlpha = 0.42;
    context.fillStyle = "#d6ffe2";
    context.font = '600 11px "Avenir Next", sans-serif';
    context.fillText(
      "LIVE MOTION PREVIEW",
      this.width * 0.58,
      this.height * 0.79,
    );
    context.restore();
  }

  private createBoard(): Board {
    const columns = 24;
    const rows = 16;
    const maxWidth = Math.min(this.width * 0.79, 1_080);
    const maxHeight = Math.min(this.height * 0.7, 700);
    const cell = Math.min(maxWidth / columns, maxHeight / rows);
    const width = cell * columns;
    const height = cell * rows;
    return {
      x: (this.width - width) / 2,
      y: (this.height - height) / 2 + 22,
      width,
      height,
      unit: cell,
    };
  }

  private drawBoard(
    snapshot: GameSnapshot,
    board: Board,
    now: number,
  ): void {
    const context = this.context;
    context.save();
    context.shadowColor = "rgba(94, 248, 192, 0.13)";
    context.shadowBlur = 36;
    context.fillStyle = "rgba(4, 17, 14, 0.78)";
    context.beginPath();
    context.roundRect(board.x, board.y, board.width, board.height, 24);
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = "rgba(119, 238, 202, 0.2)";
    context.lineWidth = 1.2;
    context.stroke();

    context.strokeStyle = "rgba(120, 205, 184, 0.035)";
    context.lineWidth = 1;
    for (let column = 1; column < 24; column += 1) {
      const x = board.x + column * board.unit;
      context.beginPath();
      context.moveTo(x, board.y);
      context.lineTo(x, board.y + board.height);
      context.stroke();
    }
    for (let row = 1; row < 16; row += 1) {
      const y = board.y + row * board.unit;
      context.beginPath();
      context.moveTo(board.x, y);
      context.lineTo(board.x + board.width, y);
      context.stroke();
    }

    this.drawWrapPortals(board, now);
    this.drawFood(
      snapshot.food,
      board,
      1 + Math.sin(now * 0.005) * 0.11,
      now,
    );
    context.restore();
  }

  private drawSnake(
    trail: TrailPoint[],
    board: Board,
    now: number,
  ): void {
    if (trail.length === 0) {
      return;
    }

    const runs: Point[][] = [];
    let run: Point[] = [];
    for (const point of trail) {
      if (point.breakBefore && run.length > 0) {
        runs.push(run);
        run = [];
      }
      run.push(this.toBoard(board, point));
    }
    if (run.length > 0) {
      runs.push(run);
    }

    const snakeWidth = Math.max(13, board.unit * 0.68);
    for (const points of runs) {
      if (points.length > 1) {
        this.strokeSnakePath(points, snakeWidth, false);
      }
    }

    const headIndex = trail.length - 1;
    const head = this.toBoard(board, trail[headIndex]);
    const previous =
      trail[headIndex - 1] ?? trail[headIndex];
    const previousScreen = this.toBoard(board, previous);
    const angle = Math.atan2(
      head.y - previousScreen.y,
      head.x - previousScreen.x,
    );
    this.drawHead(
      head,
      Number.isFinite(angle) && Math.hypot(head.x - previousScreen.x, head.y - previousScreen.y) > 2
        ? angle
        : Math.PI,
      snakeWidth * 0.55,
      now,
    );
  }

  private strokeSnakePath(
    points: Point[],
    width: number,
    idle: boolean,
  ): void {
    const context = this.context;
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";

    const path = new Path2D();
    path.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length - 1; index += 1) {
      const current = points[index];
      const next = points[index + 1];
      path.quadraticCurveTo(
        current.x,
        current.y,
        (current.x + next.x) / 2,
        (current.y + next.y) / 2,
      );
    }
    path.lineTo(points[points.length - 1].x, points[points.length - 1].y);

    context.shadowColor = SNAKE_MID;
    context.shadowBlur = idle ? 30 : 20;
    context.globalAlpha = idle ? 0.25 : 0.38;
    context.strokeStyle = SNAKE_MID;
    context.lineWidth = width * 1.95;
    context.stroke(path);

    const gradient = context.createLinearGradient(
      points[0].x,
      points[0].y,
      points[points.length - 1].x,
      points[points.length - 1].y,
    );
    gradient.addColorStop(0, SNAKE_HEAD);
    gradient.addColorStop(0.55, SNAKE_MID);
    gradient.addColorStop(1, SNAKE_TAIL);
    context.shadowBlur = 0;
    context.globalAlpha = idle ? 0.72 : 1;
    context.strokeStyle = gradient;
    context.lineWidth = width;
    context.stroke(path);
    context.globalAlpha = idle ? 0.2 : 0.38;
    context.strokeStyle = "#efffe8";
    context.lineWidth = Math.max(2, width * 0.17);
    context.stroke(path);
    context.restore();
  }

  private drawHead(
    point: Point,
    angle: number,
    radius: number,
    now: number,
  ): void {
    const context = this.context;
    context.save();
    context.translate(point.x, point.y);
    context.rotate(angle);
    context.shadowColor = SNAKE_HEAD;
    context.shadowBlur = 22;
    context.fillStyle = SNAKE_HEAD;
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;

    const blink = Math.sin(now * 0.0023) > 0.985 ? 0.2 : 1;
    context.fillStyle = "#09211b";
    for (const side of [-1, 1]) {
      context.beginPath();
      context.ellipse(
        radius * 0.24,
        side * radius * 0.32,
        radius * 0.1,
        radius * 0.15 * blink,
        0,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    context.restore();
  }

  private drawFood(
    food: FoodTarget,
    board: Board,
    pulse: number,
    now: number,
  ): void {
    const point = this.toBoard(board, food);
    const radius = Math.max(8, food.radius * board.width);
    const context = this.context;

    context.save();
    context.translate(point.x, point.y);
    for (let ring = 0; ring < 2; ring += 1) {
      const progress = (now * 0.0005 + ring * 0.5) % 1;
      context.strokeStyle = `rgba(255, 174, 66, ${0.42 * (1 - progress)})`;
      context.lineWidth = 1.3;
      context.beginPath();
      context.arc(0, 0, radius * (1.4 + progress * 1.9), 0, Math.PI * 2);
      context.stroke();
    }
    context.shadowColor = FOOD;
    context.shadowBlur = 26;
    context.fillStyle = FOOD;
    context.beginPath();
    context.arc(0, 0, radius * pulse, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = "#fff1bf";
    context.beginPath();
    context.arc(
      -radius * 0.28,
      -radius * 0.3,
      Math.max(1.5, radius * 0.2),
      0,
      Math.PI * 2,
    );
    context.fill();
    context.restore();
  }

  private drawWrapPortals(board: Board, now: number): void {
    const context = this.context;
    const segmentLength = board.unit * 0.38;
    const gap = board.unit * 0.44;
    const pulse = 0.18 + Math.sin(now * 0.003) * 0.06;
    context.save();
    context.strokeStyle = `rgba(84, 238, 224, ${pulse})`;
    context.lineWidth = 2;
    context.lineCap = "round";
    context.setLineDash([segmentLength, gap]);
    context.strokeRect(board.x, board.y, board.width, board.height);
    context.restore();
  }

  private spawnBurst(
    point: Point,
    count: number,
    colors: string[],
    speed: number,
  ): void {
    const availableSlots = Math.max(0, 90 - this.particles.length);
    for (
      let index = 0;
      index < Math.min(count, availableSlots);
      index += 1
    ) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = (0.5 + Math.random()) * speed;
      const life = 360 + Math.random() * 520;
      this.particles.push({
        x: point.x,
        y: point.y,
        velocityX: Math.cos(angle) * velocity,
        velocityY: Math.sin(angle) * velocity,
        life,
        maxLife: life,
        size: 1.5 + Math.random() * 3.2,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }

  private updateAndDrawParticles(deltaMs: number): void {
    const context = this.context;
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index];
      particle.life -= deltaMs;
      if (particle.life <= 0) {
        this.particles.splice(index, 1);
        continue;
      }
      const lifeRatio = particle.life / particle.maxLife;
      particle.x += particle.velocityX * (deltaMs / 16);
      particle.y += particle.velocityY * (deltaMs / 16);
      particle.velocityX *= 0.98;
      particle.velocityY *= 0.98;
      context.globalAlpha = lifeRatio;
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(
        particle.x,
        particle.y,
        particle.size * lifeRatio,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    context.globalAlpha = 1;
  }

  private toBoard(board: Board, point: Point): Point {
    return {
      x: board.x + point.x * board.width,
      y: board.y + point.y * board.height,
    };
  }
}
