import {
  HAND_CONNECTIONS,
  Hands,
  type NormalizedLandmark,
  type Results,
} from "@mediapipe/hands";
import type { Point, TrackedHand } from "./types";

interface PreviousHand {
  hand: TrackedHand;
  velocity: Point;
  seenAt: number;
}

const PALM_LANDMARKS = [0, 5, 9, 13, 17];

function palmCenter(landmarks: NormalizedLandmark[]): Point {
  const center = PALM_LANDMARKS.reduce(
    (sum, index) => ({
      x: sum.x + (1 - landmarks[index].x),
      y: sum.y + landmarks[index].y,
    }),
    { x: 0, y: 0 },
  );
  return {
    x: center.x / PALM_LANDMARKS.length,
    y: center.y / PALM_LANDMARKS.length,
  };
}

export class HandIdAssigner {
  private nextId = 1;
  private previous = new Map<number, PreviousHand>();

  assign(
    observations: Array<Omit<TrackedHand, "id">>,
    timestamp: number,
  ): TrackedHand[] {
    const available = new Map(this.previous);
    const assigned: Array<{ hand: TrackedHand; distance: number }> = [];

    for (const observation of observations) {
      let best: { id: number; distance: number; actualDistance: number } | null =
        null;

      for (const [id, previous] of available) {
        const elapsed = Math.max(0, timestamp - previous.seenAt);
        const predicted = {
          x: previous.hand.palm.x + previous.velocity.x * elapsed,
          y: previous.hand.palm.y + previous.velocity.y * elapsed,
        };
        const distanceToPrediction = Math.hypot(
          observation.palm.x - predicted.x,
          observation.palm.y - predicted.y,
        );
        const actualDistance = Math.hypot(
          observation.palm.x - previous.hand.palm.x,
          observation.palm.y - previous.hand.palm.y,
        );
        const distance = distanceToPrediction * 0.7 + actualDistance * 0.3;

        if (!best || distance < best.distance) {
          best = { id, distance, actualDistance };
        }
      }

      const id =
        best && best.distance < 0.35 ? best.id : (this.nextId += 1);
      if (best) {
        available.delete(best.id);
      }
      assigned.push({
        hand: { ...observation, id },
        distance: best?.distance ?? 0,
      });
    }

    const hands = assigned.map(({ hand }) => hand);
    const now = new Map<number, PreviousHand>();

    for (const hand of hands) {
      const prior = this.previous.get(hand.id);
      const elapsed = prior ? Math.max(1, timestamp - prior.seenAt) : 1;
      const velocity = prior
        ? {
            x: (hand.palm.x - prior.hand.palm.x) / elapsed,
            y: (hand.palm.y - prior.hand.palm.y) / elapsed,
          }
        : { x: 0, y: 0 };
      now.set(hand.id, { hand, velocity, seenAt: timestamp });
    }

    for (const [id, previous] of this.previous) {
      if (
        !now.has(id) &&
        timestamp - previous.seenAt < 1_500 &&
        available.has(id)
      ) {
        now.set(id, previous);
      }
    }
    this.previous = now;

    return hands;
  }

  reset(): void {
    this.previous.clear();
  }
}

export class HandTracker {
  private hands: Hands | null = null;
  private readonly assigner = new HandIdAssigner();
  private latest: TrackedHand[] = [];
  private busy = false;
  private lastSentAt = 0;
  private resultCount = 0;
  private fpsWindowStartedAt = performance.now();
  private trackingFps = 0;

  async initialize(): Promise<void> {
    if (this.hands) {
      return;
    }
    this.hands = new Hands({
      locateFile: (file) => `/mediapipe-hands/${file}`,
    });
    this.hands.setOptions({
      selfieMode: false,
      maxNumHands: 2,
      modelComplexity: 0,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.38,
    });
    this.hands.onResults((results) => this.handleResults(results));
    await this.hands.initialize();
  }

  async process(video: HTMLVideoElement, timestamp: number): Promise<void> {
    if (
      !this.hands ||
      this.busy ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      timestamp - this.lastSentAt < 32
    ) {
      return;
    }

    this.busy = true;
    this.lastSentAt = timestamp;
    try {
      await this.hands.send({ image: video });
    } catch (error) {
      console.error("Hand tracking frame failed", error);
    } finally {
      this.busy = false;
    }
  }

  getHands(): TrackedHand[] {
    return this.latest;
  }

  getFps(): number {
    return this.trackingFps;
  }

  reset(): void {
    this.assigner.reset();
    this.latest = [];
  }

  async close(): Promise<void> {
    await this.hands?.close();
    this.hands = null;
    this.reset();
  }

  private handleResults(results: Results): void {
    const timestamp = performance.now();
    this.resultCount += 1;
    const elapsed = timestamp - this.fpsWindowStartedAt;
    if (elapsed >= 1_000) {
      this.trackingFps = (this.resultCount * 1_000) / elapsed;
      this.resultCount = 0;
      this.fpsWindowStartedAt = timestamp;
    }
    const observations = results.multiHandLandmarks.map(
      (landmarks, index) => ({
        palm: palmCenter(landmarks),
        confidence: results.multiHandedness[index]?.score ?? 0,
        handedness: results.multiHandedness[index]?.label ?? "Unknown",
        landmarks: landmarks.map((landmark) => ({
          x: landmark.x,
          y: landmark.y,
          z: landmark.z,
        })),
      }),
    );
    this.latest = this.assigner.assign(observations, timestamp);
  }
}

export function drawHandOverlay(
  canvas: HTMLCanvasElement,
  hands: TrackedHand[],
  controlHandId: number | null,
  video: HTMLVideoElement,
): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio, 2);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  const context = canvas.getContext("2d");
  if (!context) {
    return;
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, rect.width, rect.height);
  const videoWidth = video.videoWidth || 640;
  const videoHeight = video.videoHeight || 480;
  const videoAspect = videoWidth / videoHeight;
  const canvasAspect = rect.width / rect.height;
  let drawWidth: number;
  let drawHeight: number;

  if (canvasAspect > videoAspect) {
    drawWidth = rect.width;
    drawHeight = drawWidth / videoAspect;
  } else {
    drawHeight = rect.height;
    drawWidth = drawHeight * videoAspect;
  }
  const offsetX = (rect.width - drawWidth) / 2;
  const offsetY = (rect.height - drawHeight) / 2;
  const darkTheme =
    document.documentElement.dataset.theme === "dark";

  for (const hand of hands) {
    const isControl = hand.id === controlHandId;
    const guideColor = isControl
      ? darkTheme
        ? "#ff38d9"
        : "#e9009c"
      : darkTheme
        ? "rgba(222, 240, 236, 0.48)"
        : "rgba(48, 76, 84, 0.46)";
    const boneColor = isControl
      ? darkTheme
        ? "#fffdf5"
        : "#071a20"
      : darkTheme
        ? "rgba(227, 238, 233, 0.55)"
        : "rgba(20, 54, 64, 0.55)";
    const point = (index: number) => ({
      x: offsetX + (1 - hand.landmarks[index].x) * drawWidth,
      y: offsetY + hand.landmarks[index].y * drawHeight,
    });

    context.strokeStyle = darkTheme
      ? "rgba(3, 10, 8, 0.9)"
      : "rgba(255, 255, 255, 0.92)";
    context.lineWidth = isControl ? 5.5 : 3.8;
    context.lineCap = "round";
    for (const [start, end] of HAND_CONNECTIONS) {
      const from = point(start);
      const to = point(end);
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
    }

    context.strokeStyle = boneColor;
    context.lineWidth = isControl ? 2.6 : 1.4;
    context.lineCap = "round";
    for (const [start, end] of HAND_CONNECTIONS) {
      const from = point(start);
      const to = point(end);
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
    }

    for (let index = 0; index < hand.landmarks.length; index += 1) {
      const landmark = point(index);
      context.fillStyle = guideColor;
      context.beginPath();
      context.arc(
        landmark.x,
        landmark.y,
        index === 9 ? 5.5 : isControl ? 3 : 2,
        0,
        Math.PI * 2,
      );
      context.fill();
    }

    if (isControl) {
      const fingertip = point(8);
      context.strokeStyle = "#ffffff";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(fingertip.x, fingertip.y, 9, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = "#fffdf6";
      context.beginPath();
      context.arc(fingertip.x, fingertip.y, 12, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = guideColor;
      context.beginPath();
      context.arc(fingertip.x, fingertip.y, 3, 0, Math.PI * 2);
      context.fill();
    }
  }
}
