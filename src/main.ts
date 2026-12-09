import "./style.css";
import { AudioFeedback } from "./audio";
import { CameraService } from "./camera";
import { SnakeGame } from "./game";
import { GestureController } from "./gesture-controller";
import { drawHandOverlay, HandTracker } from "./hand-tracker";
import { fingerTipToBoard } from "./pointer-mapper";
import { GameRenderer } from "./renderer";
import type {
  Direction,
  GameEvent,
  GestureFrame,
  Point,
  TrackedHand,
} from "./types";

type AppState =
  | "attract"
  | "loading"
  | "waiting"
  | "playing"
  | "paused"
  | "gameover"
  | "error";

type InputMode = "gesture" | "keyboard";

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) {
    throw new Error(`Missing element: ${selector}`);
  }
  return found;
}

function svgElement<T extends SVGElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) {
    throw new Error(`Missing SVG element: ${selector}`);
  }
  return found;
}

const app = element<HTMLElement>("#app");
const gameCanvas = element<HTMLCanvasElement>("#game-canvas");
const cameraVideo = element<HTMLVideoElement>("#camera-video");
const handCanvas = element<HTMLCanvasElement>("#hand-canvas");
const startButton = element<HTMLButtonElement>("#start-button");
const retryButton = element<HTMLButtonElement>("#retry-button");
const resumeButton = element<HTMLButtonElement>("#resume-button");
const playAgainButton = element<HTMLButtonElement>("#play-again-button");
const scoreValue = element<HTMLElement>("#score-value");
const bestValue = element<HTMLElement>("#best-value");
const finalScore = element<HTMLElement>("#final-score");
const resultMessage = element<HTMLElement>("#result-message");
const trackingStatus = element<HTMLElement>("#tracking-status");
const handCount = element<HTMLElement>("#hand-count");
const cameraDot = element<HTMLElement>("#camera-dot");
const cameraStandby = element<HTMLElement>("#camera-standby");
const lockProgress = svgElement<SVGCircleElement>("#lock-progress");
const reticle = element<HTMLElement>("#reticle");
const playHintText = element<HTMLElement>("#play-hint-text");
const pauseOverlay = element<HTMLElement>("#pause-overlay");
const pauseTitle = element<HTMLElement>("#pause-title");
const pauseCopy = element<HTMLElement>("#pause-copy");
const gameOverOverlay = element<HTMLElement>("#game-over-overlay");
const countdownValue = element<HTMLElement>("#countdown-value");
const errorBanner = element<HTMLElement>("#error-banner");
const errorCopy = element<HTMLElement>("#error-copy");
const toast = element<HTMLElement>("#toast");
const fpsLabel = element<HTMLElement>("#fps-label");
const cameraCard = element<HTMLElement>("#camera-card");

const cameraService = new CameraService();
const handTracker = new HandTracker();
const gestureController = new GestureController();
const game = new SnakeGame();
const renderer = new GameRenderer(gameCanvas);
const audio = new AudioFeedback();

let state: AppState = "attract";
let inputMode: InputMode = "gesture";
let pauseReason: "gesture" | "manual" | null = null;
let trackerReady = false;
let latestHands: TrackedHand[] = [];
let latestGesture: GestureFrame = gestureController.update([], performance.now());
let lastFrameAt = performance.now();
let lastRenderedScore = -1;
let smoothedFinger: Point | null = null;
let keyboardPoint: Point = { x: 0.5, y: 0.5 };
const pressedDirections = new Set<Direction>();
let gameOverDeadline = 0;
let toastTimer = 0;
let smoothedFps = 60;
let fpsSampleStartedAt = performance.now();
let fpsSampleFrames = 0;
let bestScore = readBestScore();

const GAME_OVER_DURATION_MS = 10_000;

function setState(nextState: AppState): void {
  state = nextState;
  app.dataset.state = nextState;
}

async function startTracking(): Promise<void> {
  if (trackerReady) {
    setState("waiting");
    return;
  }

  setState("loading");
  startButton.disabled = true;
  startButton.textContent = "正在唤醒摄像头…";
  trackingStatus.textContent = "正在请求摄像头权限";
  errorBanner.hidden = true;

  try {
    await cameraService.start(cameraVideo);
    trackingStatus.textContent = "正在加载本地手部模型";
    await handTracker.initialize();
    trackerReady = true;
    cameraStandby.hidden = true;
    cameraDot.classList.add("is-live");
    startButton.textContent = "手势追踪已就绪";
    trackingStatus.textContent = "将一只手伸入画面中央";
    setState("waiting");
  } catch (error) {
    console.error(error);
    cameraService.stop();
    await handTracker.close().catch(() => undefined);
    startButton.disabled = false;
    startButton.textContent = "再次启动手势追踪";
    showCameraError(error);
    setState("error");
  }
}

function showCameraError(error: unknown): void {
  const name =
    error instanceof DOMException
      ? error.name
      : error instanceof Error
        ? error.message
        : "";

  if (name === "NotAllowedError" || name === "SecurityError") {
    errorCopy.textContent =
      "请在浏览器地址栏允许摄像头访问，然后点击重试。";
  } else if (name === "NotFoundError" || name === "OverconstrainedError") {
    errorCopy.textContent =
      "没有找到可用的摄像头。请关闭占用摄像头的其他应用后重试。";
  } else if (name === "NotReadableError") {
    errorCopy.textContent =
      "摄像头正被其他应用占用。关闭相关应用后点击重试。";
  } else {
    errorCopy.textContent =
      "手部追踪没有成功启动。可以使用方向键继续测试游戏，或点击重试。";
  }
  errorBanner.hidden = false;
  trackingStatus.textContent = "摄像头未就绪";
  cameraStandby.hidden = false;
}

function fingerTip(hand: TrackedHand | undefined): Point | null {
  const tip = hand?.landmarks[8];
  if (!tip) {
    return null;
  }
  return fingerTipToBoard({ x: 1 - tip.x, y: tip.y });
}

function controlFingerTip(): Point | null {
  if (latestGesture.controlHandId === null) {
    return null;
  }
  return fingerTip(
    latestHands.find(
      (hand) => hand.id === latestGesture.controlHandId,
    ),
  );
}

function smoothFingerPoint(point: Point): Point {
  if (
    !smoothedFinger ||
    Math.abs(point.x - smoothedFinger.x) > 0.4 ||
    Math.abs(point.y - smoothedFinger.y) > 0.4
  ) {
    smoothedFinger = { ...point };
    return point;
  }

  smoothedFinger = {
    x: smoothedFinger.x + (point.x - smoothedFinger.x) * 0.52,
    y: smoothedFinger.y + (point.y - smoothedFinger.y) * 0.52,
  };
  return smoothedFinger;
}

function beginRound(mode: InputMode, startPoint?: Point): void {
  const point =
    startPoint ??
    (mode === "gesture"
      ? (controlFingerTip() ?? { x: 0.5, y: 0.5 })
      : keyboardPoint);
  game.reset();
  game.start(point);
  inputMode = mode;
  if (mode === "keyboard") {
    keyboardPoint = { ...point };
  }
  pauseReason = null;
  pauseOverlay.hidden = true;
  gameOverOverlay.hidden = true;
  errorBanner.hidden = true;
  setState("playing");
  void audio.unlock().then(() => audio.start());
  showToast(
    mode === "gesture"
      ? "食指尖已连接 · 移动手指拖动蛇身"
      : "键盘控制已接管",
  );
}

function pauseRound(reason: "gesture" | "manual"): void {
  if (state !== "playing") {
    return;
  }
  pauseReason = reason;
  game.pause();
  setState("paused");
  pauseTitle.textContent =
    reason === "gesture" ? "回到控制圈" : "游戏已暂停";
  pauseCopy.textContent =
    reason === "gesture"
      ? "把食指尖重新放回摄像头中央，稳定停留一秒后继续。也可以按方向键接管。"
      : "按空格继续，或点击下方按钮切换到键盘控制。";
  pauseOverlay.hidden = false;
  audio.pause();
}

function resumeRoundWithKeyboard(): void {
  if (state !== "paused") {
    return;
  }
  inputMode = "keyboard";
  keyboardPoint =
    game.getSnapshot().trail.at(-1) ?? keyboardPoint;
  pauseReason = null;
  pauseOverlay.hidden = true;
  game.resume();
  setState("playing");
  void audio.unlock();
}

function finishRound(event: Extract<GameEvent, { type: "game-over" }>): void {
  if (state === "gameover") {
    return;
  }
  setState("gameover");
  gameOverDeadline = performance.now() + GAME_OVER_DURATION_MS;
  gameOverOverlay.hidden = false;
  finalScore.textContent = formatScore(event.score);
  updateBestScore(event.score);
  resultMessage.textContent =
    event.score > 0
      ? "能量已记录。再试一次，让蛇更长。"
      : "先把一只手放到画面中央，再用食指尖拖动蛇身。";
  audio.gameOver();
}

function resetToWaiting(): void {
  game.reset();
  gestureController.reset();
  smoothedFinger = null;
  gameOverOverlay.hidden = false;
  pauseOverlay.hidden = true;
  pauseReason = null;
  inputMode = "gesture";

  if (trackerReady) {
    setState("waiting");
    gameOverOverlay.hidden = true;
  } else {
    setState("attract");
    gameOverOverlay.hidden = true;
  }
}

function playAgain(): void {
  gameOverOverlay.hidden = true;
  if (inputMode === "gesture" && latestGesture.phase === "active") {
    beginRound("gesture", controlFingerTip() ?? undefined);
    return;
  }
  gestureController.reset();
  game.reset();
  if (trackerReady) {
    setState("waiting");
  } else {
    beginRound("keyboard");
  }
}

function handleGameEvents(events: GameEvent[], now: number): void {
  for (const event of events) {
    renderer.emit(event, now);
    if (event.type === "eat") {
      audio.eat();
      lastRenderedScore = -1;
      showToast(`+1 · ${formatScore(event.score)} 能量`);
    } else if (event.type === "wrap") {
      audio.wrap();
    } else if (event.type === "game-over") {
      finishRound(event);
    }
  }
}

function updateGestureUi(frame: GestureFrame, now: number): void {
  latestGesture = frame;
  handCount.textContent =
    frame.handCount === 1 ? "1 HAND" : `${frame.handCount} HANDS`;
  handCanvas.dataset.locked = String(frame.controlHandId !== null);
  cameraCard.dataset.locked = String(frame.controlHandId !== null);
  cameraCard.dataset.secondHand = String(frame.hasSecondHand);
  reticle.dataset.phase = frame.phase;
  reticle.style.setProperty("--lock-progress", String(frame.progress));
  lockProgress.style.strokeDashoffset = String(100 - frame.progress * 100);

  let hint = "将手掌停在中央圆圈内";
  if (!trackerReady) {
    hint = "启动手势追踪，或直接按方向键";
  } else if (frame.overlap) {
    hint = "双手交叠 · 请稍微分开手掌";
  } else if (frame.hasSecondHand) {
    hint = "只使用高亮标记的控制手";
  } else if (frame.phase === "locking") {
    hint = `保持手掌 · ${Math.round(frame.progress * 100)}%`;
  } else if (frame.phase === "active") {
    hint = "食指尖就是蛇头 · 移动手指拖动蛇身";
  } else if (frame.phase === "suspended") {
    hint = "手部暂时丢失 · 蛇会停在当前位置";
  } else if (frame.phase === "relock") {
    hint = "游戏暂停 · 用一只手重新锁定";
  } else if (frame.handCount > 0) {
    hint = "把手掌移动到中央控制圈";
  }
  playHintText.textContent = hint;

  if (frame.phase === "active") {
    trackingStatus.textContent = frame.hasSecondHand
      ? "控制手已锁定 · 另一只手已忽略"
      : "控制手已锁定 · 本地追踪中";
  } else if (frame.phase === "locking") {
    trackingStatus.textContent = "检测到手部 · 正在锁定";
  } else if (frame.phase === "suspended") {
    trackingStatus.textContent = "手部暂时丢失";
  } else if (frame.phase === "relock") {
    trackingStatus.textContent = "等待重新锁定";
  } else if (frame.handCount > 0) {
    trackingStatus.textContent = "手部已进入画面";
  } else if (trackerReady) {
    trackingStatus.textContent = "等待手部进入画面";
  }

  void now;
}

function updateScore(): void {
  const snapshot = game.getSnapshot();
  if (snapshot.score === lastRenderedScore) {
    return;
  }
  lastRenderedScore = snapshot.score;
  scoreValue.textContent = formatScore(snapshot.score);
  if (snapshot.score > 0) {
    scoreValue.classList.remove("score-pop");
    void scoreValue.offsetWidth;
    scoreValue.classList.add("score-pop");
  }
}

function updateBestScore(score: number): void {
  if (score <= bestScore) {
    return;
  }
  bestScore = score;
  bestValue.textContent = formatScore(bestScore);
  try {
    localStorage.setItem("gesture-snake-best", String(bestScore));
  } catch {
    // Local storage may be unavailable in private browsing.
  }
}

function readBestScore(): number {
  try {
    return Number(localStorage.getItem("gesture-snake-best")) || 0;
  } catch {
    return 0;
  }
}

function formatScore(score: number): string {
  return String(score).padStart(2, "0");
}

function showToast(message: string): void {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("is-visible");
  }, 1_500);
}

function updateKeyboardPoint(deltaMs: number): void {
  let directionX = 0;
  let directionY = 0;
  if (pressedDirections.has("left")) {
    directionX -= 1;
  }
  if (pressedDirections.has("right")) {
    directionX += 1;
  }
  if (pressedDirections.has("up")) {
    directionY -= 1;
  }
  if (pressedDirections.has("down")) {
    directionY += 1;
  }

  const magnitude = Math.hypot(directionX, directionY);
  if (magnitude === 0) {
    return;
  }

  const speed = 0.42;
  keyboardPoint.x +=
    (directionX / magnitude) * speed * (deltaMs / 1_000);
  keyboardPoint.y +=
    (directionY / magnitude) * speed * (deltaMs / 1_000);

  if (keyboardPoint.x < 0) {
    keyboardPoint.x += 1;
  } else if (keyboardPoint.x > 1) {
    keyboardPoint.x -= 1;
  }
  if (keyboardPoint.y < 0) {
    keyboardPoint.y += 1;
  } else if (keyboardPoint.y > 1) {
    keyboardPoint.y -= 1;
  }
}

function updateLoop(timestamp: number): void {
  const deltaMs = Math.min(50, timestamp - lastFrameAt);
  lastFrameAt = timestamp;

  if (trackerReady) {
    void handTracker.process(cameraVideo, timestamp);
    latestHands = handTracker.getHands();
    const frame = gestureController.update(latestHands, timestamp);
    updateGestureUi(frame, timestamp);

    if (state === "waiting" && frame.phase === "active") {
      beginRound("gesture", controlFingerTip() ?? undefined);
    } else if (
      state === "playing" &&
      inputMode === "gesture" &&
      frame.phase === "relock"
    ) {
      pauseRound("gesture");
    } else if (
      state === "paused" &&
      pauseReason === "gesture" &&
      frame.phase === "active"
    ) {
      game.resume();
      pauseReason = null;
      pauseOverlay.hidden = true;
      setState("playing");
    }
  } else {
    latestHands = [];
    updateGestureUi(gestureController.update([], timestamp), timestamp);
  }

  drawHandOverlay(
    handCanvas,
    latestHands,
    latestGesture.controlHandId,
  );

  if (state === "playing") {
    let events: GameEvent[] = [];
    if (inputMode === "gesture") {
      const tip = controlFingerTip();
      if (tip) {
        events = game.update(smoothFingerPoint(tip));
      }
    } else {
      updateKeyboardPoint(deltaMs);
      events = game.update(keyboardPoint);
    }
    handleGameEvents(events, timestamp);
  }

  if (state === "gameover") {
    const remaining = Math.max(0, gameOverDeadline - timestamp);
    countdownValue.textContent = String(Math.ceil(remaining / 1_000));
    if (remaining <= 0) {
      resetToWaiting();
    }
  }

  updateScore();
  renderer.render(game.getSnapshot(), {
    state,
    gesture: latestGesture,
    timestamp,
    deltaMs,
  });

  fpsSampleFrames += 1;
  if (timestamp - fpsSampleStartedAt >= 600) {
    const sampleFps =
      (fpsSampleFrames * 1_000) / (timestamp - fpsSampleStartedAt);
    smoothedFps = smoothedFps * 0.45 + sampleFps * 0.55;
    fpsLabel.textContent = `RENDER ${Math.round(smoothedFps)} FPS`;
    fpsSampleFrames = 0;
    fpsSampleStartedAt = timestamp;
  }

  requestAnimationFrame(updateLoop);
}

function wireEvents(): void {
  startButton.addEventListener("click", () => {
    void startTracking();
  });
  retryButton.addEventListener("click", () => {
    void startTracking();
  });
  resumeButton.addEventListener("click", () => {
    resumeRoundWithKeyboard();
  });
  playAgainButton.addEventListener("click", playAgain);

  window.addEventListener("resize", () => renderer.resize());

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") {
      pauseRound("manual");
    }
  });

  window.addEventListener("blur", () => {
    pressedDirections.clear();
    if (state === "playing") {
      pauseRound("manual");
    }
  });

  window.addEventListener("keydown", (event) => {
    const directions: Record<string, Direction | undefined> = {
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
    };
    const direction = directions[event.key];

    if (direction) {
      event.preventDefault();
      void audio.unlock();
      if (state === "paused") {
        resumeRoundWithKeyboard();
      } else if (
        state === "attract" ||
        state === "error" ||
        state === "waiting" ||
        state === "gameover"
      ) {
        beginRound("keyboard", keyboardPoint);
      }
      pressedDirections.add(direction);
      return;
    }

    if (event.code === "Space") {
      event.preventDefault();
      if (state === "playing") {
        pauseRound("manual");
      } else if (state === "paused") {
        resumeRoundWithKeyboard();
      } else if (state === "waiting" || state === "gameover") {
        inputMode = "keyboard";
        beginRound("keyboard");
      }
    }

    if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      resetToWaiting();
    }
  });

  window.addEventListener("keyup", (event) => {
    const directions: Record<string, Direction | undefined> = {
      ArrowUp: "up",
      ArrowDown: "down",
      ArrowLeft: "left",
      ArrowRight: "right",
    };
    const direction = directions[event.key];
    if (direction) {
      pressedDirections.delete(direction);
    }
  });
}

bestValue.textContent = formatScore(bestScore);
app.dataset.state = state;
wireEvents();
requestAnimationFrame(updateLoop);
