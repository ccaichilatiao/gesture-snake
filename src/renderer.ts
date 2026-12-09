import type {
  GameEvent,
  GameSnapshot,
  GestureFrame,
  Point,
} from "./types";

interface Board {
  x: number;
  y: number;
  width: number;
  height: number;
  cell: number;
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
        this.cellCenter(board, event.food),
        18,
        [SNAKE_HEAD, FOOD, "#ffffff"],
        1.8,
      );
    }

    if (event.type === "wrap") {
      const entry = this.cellCenter(board, { x: event.x, y: event.y });
      const exit = this.wrapExitPoint(board, event);
      this.spawnBurst(exit, 10, [SNAKE_TAIL, "#ffffff"], 1.5);
      this.spawnBurst(entry, 14, [SNAKE_HEAD, SNAKE_TAIL], 1.7);
    }

    if (event.type === "game-over") {
      const head = board;
      this.spawnBurst(
        {
          x: head.x + head.width / 2,
          y: head.y + head.height / 2,
        },
        42,
        [FOOD, "#ff6f59", "#ffffff"],
        3.2,
      );
      this.shakeUntil = now + 320;
      this.shakeStrength = 8;
    }
  }

  render(
    snapshot: GameSnapshot,
    options: RenderOptions,
  ): void {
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
      this.drawSnake(snapshot, board, now);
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
    const spacing = 54;
    for (let x = 0; x < this.width; x += spacing) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, this.height);
      context.stroke();
    }
    for (let y = 0; y < this.height; y += spacing) {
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
      const radius =
        Math.min(this.width, this.height) * (0.28 + index * 0.115);
      context.beginPath();
      context.arc(centerX, centerY, radius, 0, Math.PI * 2);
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
    const count = 19;
    const amplitude = Math.min(64, this.height * 0.075);

    for (let index = 0; index < count; index += 1) {
      const progress = index / (count - 1);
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
    const angle = Math.atan2(head.y - next.y, head.x - next.x);
    this.drawHead(head, angle, 25);

    const pulse = 1 + Math.sin(now * 0.003) * 0.16;
    this.drawFood(
      { x: this.width * 0.91, y: this.height * 0.28 },
      14,
      pulse,
      now,
    );

    context.save();
    context.globalAlpha = 0.42;
    context.fillStyle = "#d6ffe2";
    context.font = '600 11px "Avenir Next", sans-serif';
    context.letterSpacing = "2px";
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
      cell,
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
    this.roundRect(
      board.x,
      board.y,
      board.width,
      board.height,
      24,
    );
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = "rgba(119, 238, 202, 0.2)";
    context.lineWidth = 1.2;
    context.stroke();

    context.strokeStyle = "rgba(120, 205, 184, 0.035)";
    context.lineWidth = 1;
    for (let column = 1; column < this.columnsFromBoard(board); column += 1) {
      const x = board.x + column * board.cell;
      context.beginPath();
      context.moveTo(x, board.y);
      context.lineTo(x, board.y + board.height);
      context.stroke();
    }
    for (let row = 1; row < this.rowsFromBoard(board); row += 1) {
      const y = board.y + row * board.cell;
      context.beginPath();
      context.moveTo(board.x, y);
      context.lineTo(board.x + board.width, y);
      context.stroke();
    }

    this.drawWrapPortals(board, now);

    const foodPulse = 1 + Math.sin(now * 0.005) * 0.11;
    this.drawFood(
      this.cellCenter(board, snapshot.food),
      board.cell * 0.37,
      foodPulse,
      now,
    );
    context.restore();
  }

  private drawSnake(
    snapshot: GameSnapshot,
    board: Board,
    now: number,
  ): void {
    const progress = snapshot.tickProgress;
    const points = snapshot.snake.map((segment, index) => {
      const previous =
        snapshot.previousSnake[
          Math.min(index, snapshot.previousSnake.length - 1)
        ] ?? segment;
      return this.cellCenter(board, {
        x: previous.x + (segment.x - previous.x) * progress,
        y: previous.y + (segment.y - previous.y) * progress,
      });
    });

    if (points.length < 2) {
      return;
    }
    this.strokeSnakeRuns(points, board, board.cell * 0.65, false);

    const head = points[0];
    const next = points[1];
    const angle = Math.atan2(head.y - next.y, head.x - next.x);
    this.drawHead(head, angle, board.cell * 0.62, now);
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
    const finalPoint = points[points.length - 1];
    path.lineTo(finalPoint.x, finalPoint.y);

    context.shadowColor = SNAKE_MID;
    context.shadowBlur = idle ? 30 : 20;
    context.globalAlpha = idle ? 0.25 : 0.38;
    context.strokeStyle = SNAKE_MID;
    context.lineWidth = width * 1.95;
    context.stroke(path);

    const gradient = context.createLinearGradient(
      points[0].x,
      points[0].y,
      finalPoint.x,
      finalPoint.y,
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

  private strokeSnakeRuns(
    points: Point[],
    board: Board,
    width: number,
    idle: boolean,
  ): void {
    let runStart = 0;
    for (let index = 1; index <= points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      const disconnected =
        current &&
        Math.hypot(current.x - previous.x, current.y - previous.y) >
          board.cell * 1.5;
      if (current && !disconnected) {
        continue;
      }

      const run = points.slice(runStart, index);
      if (run.length > 1) {
        this.strokeSnakePath(run, width, idle);
      }
      runStart = index;
    }
  }

  private drawWrapPortals(board: Board, now: number): void {
    const context = this.context;
    const segmentLength = board.cell * 0.38;
    const gap = board.cell * 0.44;
    const pulse = 0.18 + Math.sin(now * 0.003) * 0.06;

    context.save();
    context.strokeStyle = `rgba(84, 238, 224, ${pulse})`;
    context.lineWidth = 2;
    context.lineCap = "round";

    for (let x = board.x + board.cell * 0.25; x < board.x + board.width;) {
      context.beginPath();
      context.moveTo(x, board.y);
      context.lineTo(Math.min(x + segmentLength, board.x + board.width), board.y);
      context.stroke();
      context.beginPath();
      context.moveTo(x, board.y + board.height);
      context.lineTo(
        Math.min(x + segmentLength, board.x + board.width),
        board.y + board.height,
      );
      context.stroke();
      x += segmentLength + gap;
    }

    for (let y = board.y + board.cell * 0.25; y < board.y + board.height;) {
      context.beginPath();
      context.moveTo(board.x, y);
      context.lineTo(board.x, Math.min(y + segmentLength, board.y + board.height));
      context.stroke();
      context.beginPath();
      context.moveTo(board.x + board.width, y);
      context.lineTo(
        board.x + board.width,
        Math.min(y + segmentLength, board.y + board.height),
      );
      context.stroke();
      y += segmentLength + gap;
    }
    context.restore();
  }

  private wrapExitPoint(
    board: Board,
    event: Extract<GameEvent, { type: "wrap" }>,
  ): Point {
    if (event.direction === "up") {
      return {
        x: board.x + (event.x + 0.5) * board.cell,
        y: board.y,
      };
    }
    if (event.direction === "down") {
      return {
        x: board.x + (event.x + 0.5) * board.cell,
        y: board.y + board.height,
      };
    }
    if (event.direction === "left") {
      return {
        x: board.x,
        y: board.y + (event.y + 0.5) * board.cell,
      };
    }
    return {
      x: board.x + board.width,
      y: board.y + (event.y + 0.5) * board.cell,
    };
  }

  private drawHead(
    point: Point,
    angle: number,
    radius: number,
    now = 0,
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
    point: Point,
    radius: number,
    pulse: number,
    now: number,
  ): void {
    const context = this.context;
    context.save();
    context.translate(point.x, point.y);

    for (let ring = 0; ring < 2; ring += 1) {
      const ringProgress = ((now * 0.0005 + ring * 0.5) % 1);
      context.strokeStyle = `rgba(255, 174, 66, ${
        0.42 * (1 - ringProgress)
      })`;
      context.lineWidth = 1.3;
      context.beginPath();
      context.arc(0, 0, radius * (1.4 + ringProgress * 1.9), 0, Math.PI * 2);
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

  private spawnBurst(
    point: Point,
    count: number,
    colors: string[],
    speed: number,
  ): void {
    const availableSlots = Math.max(0, 90 - this.particles.length);
    const particleCount = Math.min(count, availableSlots);
    for (let index = 0; index < particleCount; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = (0.5 + Math.random()) * speed;
      const life = 420 + Math.random() * 520;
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
      particle.velocityX *= 0.985;
      particle.velocityY *= 0.985;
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

  private cellCenter(board: Board, point: Point): Point {
    return {
      x: board.x + (point.x + 0.5) * board.cell,
      y: board.y + (point.y + 0.5) * board.cell,
    };
  }

  private roundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
  ): void {
    this.context.beginPath();
    this.context.roundRect(x, y, width, height, radius);
  }

  private columnsFromBoard(board: Board): number {
    return Math.round(board.width / board.cell);
  }

  private rowsFromBoard(board: Board): number {
    return Math.round(board.height / board.cell);
  }
}
