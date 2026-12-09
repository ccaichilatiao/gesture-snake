import type { GestureFrame, Point, TrackedHand } from "./types";

interface GestureControllerOptions {
  controlWidth?: number;
  controlHeight?: number;
  lockHoldMs?: number;
  switchHoldMs?: number;
  lostPauseMs?: number;
  smoothing?: number;
  overlapDistance?: number;
}

export class GestureController {
  private readonly controlWidth: number;
  private readonly controlHeight: number;
  private readonly lockHoldMs: number;
  private readonly switchHoldMs: number;
  private readonly lostPauseMs: number;
  private readonly smoothing: number;
  private readonly overlapDistance: number;

  private controlHandId: number | null = null;
  private lockCandidateId: number | null = null;
  private lockCandidateSince = 0;
  private lockHoldDuration = 0;
  private lastSeenAt = 0;
  private requireSwitch = false;
  private smoothedPalm: Point | null = null;

  constructor(options: GestureControllerOptions = {}) {
    this.controlWidth = options.controlWidth ?? 0.5;
    this.controlHeight = options.controlHeight ?? 0.55;
    this.lockHoldMs = options.lockHoldMs ?? 600;
    this.switchHoldMs = options.switchHoldMs ?? 1_000;
    this.lostPauseMs = options.lostPauseMs ?? 700;
    this.smoothing = options.smoothing ?? 0.42;
    this.overlapDistance = options.overlapDistance ?? 0.065;
  }

  update(hands: TrackedHand[], timestamp: number): GestureFrame {
    const activeHand =
      this.controlHandId === null
        ? undefined
        : hands.find((hand) => hand.id === this.controlHandId);
    const overlap = this.hasOverlappingHands(hands);

    if (activeHand) {
      this.lastSeenAt = timestamp;
      return this.updateActiveHand(activeHand, hands, timestamp, overlap);
    }

    if (this.controlHandId !== null) {
      const lostForMs = timestamp - this.lastSeenAt;
      if (lostForMs <= this.lostPauseMs) {
        return this.frame(
          "suspended",
          this.lockProgress(timestamp),
          this.controlHandId,
          hands,
          overlap,
          false,
        );
      }

      this.controlHandId = null;
      this.requireSwitch = true;
      this.lockCandidateId = null;
      this.smoothedPalm = null;
    }

    return this.updateLocking(hands, timestamp, overlap);
  }

  reset(requireSwitch = false): void {
    this.controlHandId = null;
    this.lockCandidateId = null;
    this.lockCandidateSince = 0;
    this.lockHoldDuration = this.requireSwitch
      ? this.switchHoldMs
      : this.lockHoldMs;
    this.requireSwitch = requireSwitch;
    this.smoothedPalm = null;
  }

  isInsideControlZone(point: Point): boolean {
    return (
      Math.abs(point.x - 0.5) <= this.controlWidth / 2 &&
      Math.abs(point.y - 0.5) <= this.controlHeight / 2
    );
  }

  private updateActiveHand(
    activeHand: TrackedHand,
    hands: TrackedHand[],
    timestamp: number,
    overlap: boolean,
  ): GestureFrame {
    this.smoothedPalm = this.smoothPoint(
      this.smoothedPalm ?? activeHand.palm,
      activeHand.palm,
    );

    const inside = this.isInsideControlZone(this.smoothedPalm);
    return this.frame(
      "active",
      this.lockProgress(timestamp),
      activeHand.id,
      hands,
      overlap,
      !inside,
    );
  }

  private updateLocking(
    hands: TrackedHand[],
    timestamp: number,
    overlap: boolean,
  ): GestureFrame {
    const candidates = hands
      .filter((hand) => this.isInsideControlZone(hand.palm))
      .sort((left, right) => {
        const centerDistanceLeft = Math.hypot(
          left.palm.x - 0.5,
          left.palm.y - 0.5,
        );
        const centerDistanceRight = Math.hypot(
          right.palm.x - 0.5,
          right.palm.y - 0.5,
        );
        return centerDistanceLeft - centerDistanceRight;
      });
    const candidate = candidates[0];

    if (!candidate || overlap) {
      this.lockCandidateId = null;
      return this.frame(
        this.requireSwitch ? "relock" : "waiting",
        0,
        null,
        hands,
        overlap,
        false,
      );
    }

    if (this.lockCandidateId !== candidate.id) {
      this.lockCandidateId = candidate.id;
      this.lockCandidateSince = timestamp;
    }

    this.lockHoldDuration = this.requireSwitch
      ? this.switchHoldMs
      : this.lockHoldMs;
    const elapsed = timestamp - this.lockCandidateSince;
    const progress = Math.min(1, elapsed / this.lockHoldDuration);

    if (progress >= 1) {
      this.controlHandId = candidate.id;
      this.lastSeenAt = timestamp;
      this.requireSwitch = false;
      this.lockCandidateId = null;
      this.smoothedPalm = { ...candidate.palm };
      return this.frame(
        "active",
        1,
        candidate.id,
        hands,
        false,
        false,
      );
    }

    return this.frame(
      "locking",
      progress,
      null,
      hands,
      false,
      false,
    );
  }

  private smoothPoint(previous: Point, next: Point): Point {
    return {
      x: previous.x + (next.x - previous.x) * this.smoothing,
      y: previous.y + (next.y - previous.y) * this.smoothing,
    };
  }

  private hasOverlappingHands(hands: TrackedHand[]): boolean {
    for (let leftIndex = 0; leftIndex < hands.length; leftIndex += 1) {
      for (
        let rightIndex = leftIndex + 1;
        rightIndex < hands.length;
        rightIndex += 1
      ) {
        const distance = Math.hypot(
          hands[leftIndex].palm.x - hands[rightIndex].palm.x,
          hands[leftIndex].palm.y - hands[rightIndex].palm.y,
        );
        if (distance < this.overlapDistance) {
          return true;
        }
      }
    }
    return false;
  }

  private lockProgress(timestamp: number): number {
    if (this.controlHandId !== null) {
      return 1;
    }
    if (this.lockCandidateId === null) {
      return 0;
    }
    return Math.min(
      1,
      (timestamp - this.lockCandidateSince) / this.lockHoldDuration,
    );
  }

  private frame(
    phase: GestureFrame["phase"],
    progress: number,
    controlHandId: number | null,
    hands: TrackedHand[],
    overlap: boolean,
    outsideControlZone: boolean,
  ): GestureFrame {
    return {
      phase,
      progress,
      controlHandId,
      handCount: hands.length,
      hasSecondHand: hands.length > 1,
      overlap,
      outsideControlZone,
    };
  }
}
