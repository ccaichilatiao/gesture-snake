import type { Point } from "./types";

function wrapUnit(value: number): number {
  const wrapped = value % 1;
  return wrapped < 0 ? wrapped + 1 : wrapped;
}

export function fingerTipToBoard(
  tip: Point,
  pointerRange = 0.72,
): Point {
  const inset = (1 - pointerRange) / 2;
  return {
    x: wrapUnit((tip.x - inset) / pointerRange),
    y: wrapUnit((tip.y - inset) / pointerRange),
  };
}
