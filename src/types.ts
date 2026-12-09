export type Direction = "up" | "down" | "left" | "right";

export interface Point {
  x: number;
  y: number;
}

export interface TrackedLandmark {
  x: number;
  y: number;
  z: number;
}

export interface TrackedHand {
  id: number;
  palm: Point;
  confidence: number;
  handedness: "Left" | "Right" | "Unknown";
  landmarks: TrackedLandmark[];
}

export interface GameSnapshot {
  trail: TrailPoint[];
  food: FoodTarget;
  score: number;
  running: boolean;
  gameOver: boolean;
  targetLength: number;
  speed: number;
  reverseBlocked: boolean;
}

export interface TrailPoint extends Point {
  breakBefore: boolean;
}

export interface FoodTarget extends Point {
  radius: number;
}

export type GameEvent =
  | { type: "eat"; score: number; food: FoodTarget }
  | {
      type: "wrap";
      direction: Direction;
      x: number;
      y: number;
    }
  | { type: "game-over"; score: number };

export type GesturePhase =
  | "waiting"
  | "locking"
  | "active"
  | "suspended"
  | "relock";

export interface GestureFrame {
  phase: GesturePhase;
  progress: number;
  controlHandId: number | null;
  handCount: number;
  hasSecondHand: boolean;
  overlap: boolean;
  outsideControlZone: boolean;
}
