import "./style.css";
import { AudioFeedback } from "./audio";
import { CameraService } from "./camera";
import { fingerSteeringTarget } from "./finger-steering";
import { DEFAULT_INITIAL_SPEED, SnakeGame } from "./game";
import { GestureController } from "./gesture-controller";
import { drawHandOverlay, HandTracker } from "./hand-tracker";
import {
  resolveSteeringInput,
  type InputSource,
} from "./input-router";
import { GameRenderer, type ThemeName } from "./renderer";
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
  | "error";

type InputMode = InputSource;

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) {
    throw new Error(`Missing element: ${selector}`);
  }
  return found;
}

const app = element<HTMLElement>("#app");
const gameCanvas = element<HTMLCanvasElement>("#game-canvas");
const cameraVideo = element<HTMLVideoElement>("#camera-video");
const handCanvas = element<HTMLCanvasElement>("#hand-canvas");
const themeToggle = element<HTMLButtonElement>("#theme-toggle");
const themeLabel = element<HTMLElement>("#theme-label");
const startButton = element<HTMLButtonElement>("#start-button");
const startButtonLabel = element<HTMLElement>("#start-button .button-label");
const retryButton = element<HTMLButtonElement>("#retry-button");
const resumeButton = element<HTMLButtonElement>("#resume-button");
const scoreValue = element<HTMLElement>("#score-value");
const bestValue = element<HTMLElement>("#best-value");
const speedValue = element<HTMLElement>("#speed-value");
const trackingStatus = element<HTMLElement>("#tracking-status");
const handCount = element<HTMLElement>("#hand-count");
const cameraDot = element<HTMLElement>("#camera-dot");
const worldGuide = element<HTMLElement>("#world-guide");
const lockMeterFill = element<HTMLElement>("#lock-meter-fill");
const cameraOpacity = element<HTMLInputElement>("#camera-opacity");
const cameraOpacityValue = element<HTMLOutputElement>("#camera-opacity-value");
const playHintText = element<HTMLElement>("#play-hint-text");
const pauseOverlay = element<HTMLElement>("#pause-overlay");
const pauseTitle = element<HTMLElement>("#pause-title");
const pauseCopy = element<HTMLElement>("#pause-copy");
const errorBanner = element<HTMLElement>("#error-banner");
const errorCopy = element<HTMLElement>("#error-copy");
const toast = element<HTMLElement>("#toast");
const fpsLabel = element<HTMLElement>("#fps-label");
const cameraCard = element<HTMLElement>("#camera-card");

const cameraService = new CameraService();
const handTracker = new HandTracker();
const gestureController = new GestureController({
  controlWidth: 0.96,
  controlHeight: 0.96,
});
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
let lastSteeringTarget: Point | null = null;
let lastSteeringAt = 0;
let trackingInterrupted = false;
let steeringReadyAt = 0;
const pressedDirections = new Set<Direction>();
let toastTimer = 0;
let smoothedFps = 60;
let fpsSampleStartedAt = performance.now();
let fpsSampleFrames = 0;
let bestScore = readBestScore();
let theme: ThemeName = readTheme();

function setState(nextState: AppState): void {
  state = nextState;
  app.dataset.state = nextState;
}

async function startTracking(): Promise<void> {
  if (trackerReady) {
    gestureController.reset();
    setState("waiting");
    return;
  }

  setState("loading");
  startButton.disabled = true;
  startButtonLabel.textContent = "正在唤醒视觉引擎";
  trackingStatus.textContent = "正在请求摄像头权限";
  errorBanner.hidden = true;

  try {
    await cameraService.start(cameraVideo);
    trackingStatus.textContent = "正在加载本地手部模型";
    await handTracker.initialize();
    trackerReady = true;
    app.dataset.cameraReady = "true";
    cameraDot.classList.add("is-live");
    cameraDot.textContent = "LIVE";
    startButton.disabled = false;
    startButtonLabel.textContent = "开始游戏";
    trackingStatus.textContent = "视觉引擎就绪 · 等待开始";
    setState("attract");
  } catch (error) {
    console.error(error);
    cameraService.stop();
    await handTracker.close().catch(() => undefined);
    startButton.disabled = false;
    startButtonLabel.textContent = "再次启动手势追踪";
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
  app.dataset.cameraReady = "false";
  cameraDot.classList.remove("is-live");
  cameraDot.textContent = "ERROR";
}

function fingerTip(hand: TrackedHand | undefined): Point | null {
  if (!hand) {
    return null;
  }
  return fingerSteeringTarget(hand);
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
    x: smoothedFinger.x + (point.x - smoothedFinger.x) * 0.82,
    y: smoothedFinger.y + (point.y - smoothedFinger.y) * 0.82,
  };
  return smoothedFinger;
}

function keyboardTarget(): Point | null {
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
  if (directionX === 0 && directionY === 0) {
    return null;
  }

  const magnitude = Math.hypot(directionX, directionY);
  return {
    x: 0.5 + (directionX / magnitude) * 0.3,
    y: 0.5 + (directionY / magnitude) * 0.3,
  };
}

function targetForDirection(direction: Direction): Point {
  const vectors: Record<Direction, Point> = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  };
  const vector = vectors[direction];
  return {
    x: 0.5 + vector.x * 0.3,
    y: 0.5 + vector.y * 0.3,
  };
}

function beginRound(mode: InputMode, startTarget?: Point | null): void {
  const target =
    startTarget ??
    (mode === "gesture"
      ? controlFingerTip()
      : keyboardTarget());
  game.reset();
  game.start(target);
  inputMode = mode;
  trackingInterrupted = false;
  steeringReadyAt = 0;
  lastSteeringTarget = null;
  lastSteeringAt = 0;
  pauseReason = null;
  pauseOverlay.hidden = true;
  errorBanner.hidden = true;
  setState("playing");
  void audio.unlock().then(() => audio.start());
  showToast(
    mode === "gesture"
      ? "食指尖控制已连接 · 自动巡航"
      : "键盘控制已接管",
  );
}

function pauseRound(reason: "gesture" | "manual"): void {
  if (state !== "playing") {
    return;
  }
  pauseReason = reason;
  if (reason === "gesture") {
    smoothedFinger = null;
    trackingInterrupted = true;
  }
  game.pause();
  setState("paused");
  pauseTitle.textContent =
    reason === "gesture" ? "重新连接手势" : "游戏已暂停";
  pauseCopy.textContent =
    reason === "gesture"
      ? "让一只手重新进入摄像头画面，稳定停留一秒后继续。也可以按方向键接管。"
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
  if (state !== "playing") {
    return;
  }
  updateBestScore(event.score);
  audio.gameOver();
  showToast(`本局结束 · 得分 ${formatScore(event.score)} · 返回首页`);
  resetToHome();
}

function resetToHome(): void {
  game.reset();
  gestureController.reset();
  smoothedFinger = null;
  lastSteeringTarget = null;
  lastSteeringAt = 0;
  trackingInterrupted = false;
  steeringReadyAt = 0;
  pauseOverlay.hidden = true;
  pauseReason = null;
  inputMode = "gesture";
  pressedDirections.clear();
  startButton.disabled = false;
  startButtonLabel.textContent = trackerReady
    ? "开始游戏"
    : "启动手势追踪";
  setState("attract");
}

function handleGameEvents(events: GameEvent[], now: number): void {
  for (const event of events) {
    renderer.emit(event, now);
    if (event.type === "eat") {
      audio.eat();
      lastRenderedScore = -1;
      showToast(`+1 · 蛇变长 · 速度提升`);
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
  worldGuide.dataset.phase = frame.phase;
  lockMeterFill.style.transform = `scaleX(${frame.progress})`;

  let hint = "将手掌伸入画面任意位置";
  if (!trackerReady) {
    hint = "启动手势追踪，或直接按方向键";
  } else if (frame.overlap) {
    hint = "双手交叠 · 请稍微分开手掌";
  } else if (frame.hasSecondHand) {
    hint = "只使用高亮标记的控制手";
  } else if (frame.phase === "locking") {
    hint = `保持手掌 · ${Math.round(frame.progress * 100)}%`;
  } else if (frame.phase === "active") {
    hint = "移动食指尖选择方向 · 蛇自动前进";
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
  speedValue.textContent = `${(
    snapshot.speed / DEFAULT_INITIAL_SPEED
  ).toFixed(1)}×`;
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

function setCameraOpacity(percent: number): void {
  const value = Math.max(0, Math.min(85, Math.round(percent / 5) * 5));
  app.style.setProperty("--camera-opacity", String(value / 100));
  cameraOpacity.value = String(value);
  cameraOpacityValue.textContent = `${value}%`;
  try {
    localStorage.setItem("gesture-snake-camera-opacity", String(value));
  } catch {
    // Local storage may be unavailable in private browsing.
  }
}

function syncGameAspect(): void {
  game.setAspectRatio(window.innerWidth / Math.max(1, window.innerHeight));
}

function readCameraOpacity(): number {
  try {
    return Number(localStorage.getItem("gesture-snake-camera-opacity")) || 35;
  } catch {
    return 35;
  }
}

function setTheme(nextTheme: ThemeName): void {
  theme = nextTheme;
  document.documentElement.dataset.theme = nextTheme;
  themeLabel.textContent = nextTheme === "light" ? "LIGHT" : "DARK";
  themeToggle.setAttribute(
    "aria-label",
    nextTheme === "light" ? "切换到暗色模式" : "切换到亮色模式",
  );
  renderer.setTheme(nextTheme);
  try {
    localStorage.setItem("gesture-snake-theme", nextTheme);
  } catch {
    // Local storage may be unavailable in private browsing.
  }
}

function readTheme(): ThemeName {
  try {
    return localStorage.getItem("gesture-snake-theme") === "dark"
      ? "dark"
      : "light";
  } catch {
    return "light";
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

    const trackingUncertain =
      frame.phase === "suspended" ||
      frame.phase === "relock" ||
      frame.overlap;
    if (trackingUncertain) {
      smoothedFinger = null;
      trackingInterrupted = true;
    } else if (frame.phase === "active" && trackingInterrupted) {
      smoothedFinger = controlFingerTip();
      steeringReadyAt = timestamp + 80;
      trackingInterrupted = false;
    }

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
    cameraVideo,
  );

  if (state === "playing") {
    let events: GameEvent[] = [];
    const keyboardSteering = keyboardTarget();

    const tip = controlFingerTip();
    let gestureSteering: Point | null = null;
    if (tip && !latestGesture.overlap) {
      gestureSteering = smoothFingerPoint(tip);
      lastSteeringTarget = gestureSteering;
      lastSteeringAt = timestamp;
    } else if (
      inputMode === "gesture" &&
      lastSteeringTarget &&
      timestamp - lastSteeringAt <= 120
    ) {
      gestureSteering = lastSteeringTarget;
    }

    const resolved = resolveSteeringInput(
      keyboardSteering,
      gestureSteering,
      inputMode,
    );
    inputMode = resolved.source;

    if (resolved.source === "keyboard" && keyboardSteering) {
      events = game.update(deltaMs, keyboardSteering);
      playHintText.textContent = "键盘输入优先 · 松开方向键后恢复手势";
    } else if (gestureSteering && timestamp >= steeringReadyAt) {
      events = game.update(deltaMs, gestureSteering);
    } else if (inputMode === "keyboard") {
      events = game.update(deltaMs, null);
    }
    handleGameEvents(events, timestamp);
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
    fpsLabel.textContent = `RENDER ${Math.round(smoothedFps)} · HAND ${Math.round(
      handTracker.getFps(),
    )} FPS`;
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
  themeToggle.addEventListener("click", () => {
    setTheme(theme === "light" ? "dark" : "light");
  });
  cameraOpacity.addEventListener("input", () => {
    setCameraOpacity(Number(cameraOpacity.value));
  });

  window.addEventListener("resize", () => {
    renderer.resize();
    syncGameAspect();
  });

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
        state === "waiting"
      ) {
        beginRound("keyboard", targetForDirection(direction));
      } else if (state === "playing") {
        inputMode = "keyboard";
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
      } else if (state === "waiting" || state === "attract") {
        inputMode = "keyboard";
        beginRound("keyboard");
      }
    }

    if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      resetToHome();
    }
    if (event.key.toLowerCase() === "t") {
      event.preventDefault();
      setTheme(theme === "light" ? "dark" : "light");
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
setCameraOpacity(readCameraOpacity());
setTheme(theme);
syncGameAspect();
app.dataset.state = state;
wireEvents();
requestAnimationFrame(updateLoop);
