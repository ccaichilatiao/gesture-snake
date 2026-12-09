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
  snake: Point[];
  previousSnake: Point[];
  food: Point;
  direction: Direction;
  score: number;
  running: boolean;
  gameOver: boolean;
  tickProgress: number;
  speedMs: number;
}

export type GameEvent =
  | { type: "turn"; direction: Direction }
  | { type: "eat"; score: number; food: Point }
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
  direction: Direction | null;
  handCount: number;
  hasSecondHand: boolean;
  overlap: boolean;
  outsideControlZone: boolean;
}
