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

export type ThemeName = "light" | "dark";

interface RenderPalette {
  snakeHead: string;
  snakeMid: string;
  snakeTail: string;
  snakeOutline: string;
  food: string;
  background: [string, string, string];
  glowCore: string;
  glowMid: string;
  grid: string;
  vignette: string;
  orbit: string;
  orbitDot: string;
  label: string;
  boardFill: string;
  boardShadow: string;
  boardBorder: string;
  boardGrid: string;
  snakeHighlight: string;
  foodHighlight: string;
}

const LIGHT_PALETTE: RenderPalette = {
  snakeHead: "#b8ed19",
  snakeMid: "#00a89c",
  snakeTail: "#007c9b",
  snakeOutline: "#083a42",
  food: "#ff8a2d",
  background: ["#edf4f3", "#e2ecec", "#f4f7f4"],
  glowCore: "rgba(0, 166, 188, 0.09)",
  glowMid: "rgba(0, 113, 136, 0.035)",
  grid: "rgba(21, 91, 105, 0.075)",
  vignette: "rgba(199, 220, 221, 0.24)",
  orbit: "rgba(16, 100, 118, 0.11)",
  orbitDot: "rgba(18, 112, 127, 0.46)",
  label: "rgba(11, 57, 66, 0.58)",
  boardFill: "rgba(244, 249, 247, 0.58)",
  boardShadow: "rgba(12, 80, 90, 0.12)",
  boardBorder: "rgba(8, 77, 88, 0.28)",
  boardGrid: "rgba(15, 92, 105, 0.08)",
  snakeHighlight: "#f8fff3",
  foodHighlight: "#fff1bf",
};

const DARK_PALETTE: RenderPalette = {
  snakeHead: "#dcff55",
  snakeMid: "#54f0be",
  snakeTail: "#2edcf2",
  snakeOutline: "#020e12",
  food: "#ff9b3b",
  background: ["#02070d", "#04121b", "#020a11"],
  glowCore: "rgba(38, 223, 255, 0.1)",
  glowMid: "rgba(20, 90, 120, 0.035)",
  grid: "rgba(73, 220, 244, 0.055)",
  vignette: "rgba(0, 0, 0, 0.44)",
  orbit: "rgba(55, 236, 255, 0.075)",
  orbitDot: "rgba(200, 255, 77, 0.48)",
  label: "rgba(214, 255, 226, 0.42)",
  boardFill: "rgba(2, 10, 18, 0.76)",
  boardShadow: "rgba(55, 236, 255, 0.12)",
  boardBorder: "rgba(55, 236, 255, 0.24)",
  boardGrid: "rgba(55, 220, 245, 0.035)",
  snakeHighlight: "#effff7",
  foodHighlight: "#fff1bf",
};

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
  private palette = LIGHT_PALETTE;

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

  setTheme(theme: ThemeName): void {
    this.palette = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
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
        [this.palette.snakeHead, this.palette.food, "#ffffff"],
        2.1,
      );
    } else if (event.type === "game-over") {
      this.spawnBurst(
        {
          x: board.x + board.width / 2,
          y: board.y + board.height / 2,
        },
        44,
        [this.palette.food, "#ff6f59", "#ffffff"],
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
      this.drawBoard(snapshot, board);
      this.drawSnake(snapshot.trail, board, now);
    }

    this.updateAndDrawParticles(options.deltaMs);
    context.restore();
  }

  private paintBackground(): void {
    const context = this.backgroundContext;
    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const base = context.createLinearGradient(0, 0, this.width, this.height);
    base.addColorStop(0, this.palette.background[0]);
    base.addColorStop(0.58, this.palette.background[1]);
    base.addColorStop(1, this.palette.background[2]);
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
    glow.addColorStop(0, this.palette.glowCore);
    glow.addColorStop(0.45, this.palette.glowMid);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, this.width, this.height);

    context.strokeStyle = this.palette.grid;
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
    vignette.addColorStop(0, "rgba(255, 255, 255, 0)");
    vignette.addColorStop(1, this.palette.vignette);
    context.fillStyle = vignette;
    context.fillRect(0, 0, this.width, this.height);
  }

  private drawAmbientOrbit(now: number): void {
    const context = this.context;
    const centerX = this.width * 0.76;
    const centerY = this.height * 0.45;

    context.save();
    context.strokeStyle = this.palette.orbit;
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
    context.fillStyle = this.palette.orbitDot;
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
      { x: 0.91, y: 0.28, radius: 0.014 },
      this.createBoard(),
    );

    context.save();
    context.globalAlpha = 0.42;
    context.fillStyle = this.palette.label;
    context.font = '600 11px "Avenir Next", sans-serif';
    context.fillText(
      "NEURAL PATH / LIVE",
      this.width * 0.58,
      this.height * 0.79,
    );
    context.restore();
  }

  private createBoard(): Board {
    const inset = Math.max(8, Math.min(this.width, this.height) * 0.012);
    const width = Math.max(1, this.width - inset * 2);
    const height = Math.max(1, this.height - inset * 2);
    return {
      x: inset,
      y: inset,
      width,
      height,
      unit: Math.min(width / 24, height / 16),
    };
  }

  private drawBoard(
    snapshot: GameSnapshot,
    board: Board,
  ): void {
    const context = this.context;
    context.save();
    context.shadowColor = this.palette.boardShadow;
    context.shadowBlur = 36;
    context.fillStyle = this.palette.boardFill;
    context.beginPath();
    context.roundRect(board.x, board.y, board.width, board.height, 24);
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = this.palette.boardBorder;
    context.lineWidth = 1.2;
    context.stroke();

    context.strokeStyle = this.palette.boardGrid;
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

    this.drawFood(
      snapshot.food,
      board,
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

    const snakeWidth = Math.max(13, board.unit * 0.5);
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

    context.shadowColor = "rgba(4, 42, 49, 0.2)";
    context.shadowBlur = idle ? 18 : 12;
    context.globalAlpha = idle ? 0.58 : 0.92;
    context.strokeStyle = this.palette.snakeOutline;
    context.lineWidth = width * 1.42;
    context.stroke(path);

    const gradient = context.createLinearGradient(
      points[0].x,
      points[0].y,
      points[points.length - 1].x,
      points[points.length - 1].y,
    );
    gradient.addColorStop(0, this.palette.snakeHead);
    gradient.addColorStop(0.55, this.palette.snakeMid);
    gradient.addColorStop(1, this.palette.snakeTail);
    context.shadowBlur = 0;
    context.globalAlpha = idle ? 0.72 : 1;
    context.strokeStyle = gradient;
    context.lineWidth = width;
    context.stroke(path);
    context.globalAlpha = idle ? 0.25 : 0.46;
    context.strokeStyle = this.palette.snakeHighlight;
    context.lineWidth = Math.max(1.5, width * 0.12);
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
    context.shadowColor = "rgba(7, 44, 51, 0.28)";
    context.shadowBlur = 10;
    context.fillStyle = this.palette.snakeHead;
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = this.palette.snakeOutline;
    context.lineWidth = 2;
    context.stroke();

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
  ): void {
    const point = this.toBoard(board, food);
    const radius = Math.max(7, food.radius * board.width);
    const context = this.context;

    context.save();
    context.translate(point.x, point.y);
    context.fillStyle = this.palette.food;
    context.strokeStyle = this.palette.snakeOutline;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = this.palette.foodHighlight;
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
