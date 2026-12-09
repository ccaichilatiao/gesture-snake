import "./style.css";
import { AudioFeedback } from "./audio";
import { CameraService } from "./camera";
import { SnakeGame } from "./game";
import { GestureController } from "./gesture-controller";
import { drawHandOverlay, HandTracker } from "./hand-tracker";
import { GameRenderer } from "./renderer";
import type {
  Direction,
  GameEvent,
  GestureFrame,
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
const compass = element<HTMLElement>("#direction-compass");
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
let lastDirectionAt = 0;
let lastDirection: Direction | null = null;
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

function beginRound(mode: InputMode): void {
  game.reset();
  game.start();
  inputMode = mode;
  pauseReason = null;
  pauseOverlay.hidden = true;
  gameOverOverlay.hidden = true;
  errorBanner.hidden = true;
  lastDirection = null;
  compass.dataset.direction = "";
  setState("playing");
  void audio.unlock().then(() => audio.start());
  showToast(
    mode === "gesture"
      ? "控制手已锁定 · 用食指指方向"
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
      ? "把手掌重新放到摄像头中央，稳定停留一秒后继续。也可以按方向键接管。"
      : "按空格继续，或点击下方按钮切换到键盘控制。";
  pauseOverlay.hidden = false;
  audio.pause();
}

function resumeRoundWithKeyboard(): void {
  if (state !== "paused") {
    return;
  }
  inputMode = "keyboard";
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
      : "先试着把一只手放到画面中央，然后向上下左右移动。";
  audio.gameOver();
}

function resetToWaiting(): void {
  game.reset();
  gestureController.reset();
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
    beginRound("gesture");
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

function handleDirection(direction: Direction): void {
  if (state === "gameover") {
    return;
  }
  if (state !== "playing") {
    if (state === "paused") {
      resumeRoundWithKeyboard();
    } else {
      beginRound(inputMode);
    }
  }
  if (game.requestDirection(direction)) {
    lastDirection = direction;
    lastDirectionAt = performance.now();
    compass.dataset.direction = direction;
    audio.turn(direction);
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
    hint = frame.outsideControlZone
      ? "把手掌移回中央控制圈"
      : "伸出食指指向方向，蛇会跟着转弯";
  } else if (frame.phase === "suspended") {
    hint = "手部暂时丢失 · 保持当前方向";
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

  if (lastDirection && now - lastDirectionAt > 320) {
    compass.dataset.direction = "";
    lastDirection = null;
  }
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

function updateLoop(timestamp: number): void {
  const deltaMs = Math.min(50, timestamp - lastFrameAt);
  lastFrameAt = timestamp;

  if (trackerReady) {
    void handTracker.process(cameraVideo, timestamp);
    latestHands = handTracker.getHands();
    const frame = gestureController.update(latestHands, timestamp);
    updateGestureUi(frame, timestamp);

    if (state === "waiting" && frame.phase === "active") {
      beginRound("gesture");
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
    } else if (state === "playing" && inputMode === "gesture" && frame.direction) {
      handleDirection(frame.direction);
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
    const events = game.update(deltaMs);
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
      if (state === "attract" || state === "error") {
        beginRound("keyboard");
      }
      handleDirection(direction);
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
}

bestValue.textContent = formatScore(bestScore);
app.dataset.state = state;
wireEvents();
requestAnimationFrame(updateLoop);
