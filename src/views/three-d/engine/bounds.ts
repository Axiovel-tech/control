import type { Coordinate3D } from '~/utils/math';

/** Inside of the hall in world coordinates, metres. The floor is at zero. */
export type HallBounds = {
  min: [number, number];
  max: [number, number];
  height: number;
};

const SMALLEST = { x: 30, y: 20, height: 9 };

/** Free floor between what stands in the hall and its walls. */
const MARGIN = 4;

/** Sizes are multiples of this, so that the hall seldom changes. */
const STEP = 5;

/** Points farther out than this are bad positions, not part of the show. */
const FARTHEST = 300;

const isUsable = (point: Coordinate3D) =>
  point.every((value) => Number.isFinite(value) && Math.abs(value) < FARTHEST);

const span = (
  values: number[],
  smallest: number
): { min: number; max: number } => {
  const low = values.length > 0 ? Math.min(...values) : 0;
  const high = values.length > 0 ? Math.max(...values) : 0;
  const size =
    Math.ceil(Math.max(high - low + 2 * MARGIN, smallest) / STEP) * STEP;
  const centre = (low + high) / 2;
  return { min: centre - size / 2, max: centre + size / 2 };
};

/** The empty hall around the given points. */
export const hallAround = (points: Coordinate3D[]): HallBounds => {
  const usable = points.filter(isUsable);
  const x = span(
    usable.map((point) => point[0]),
    SMALLEST.x
  );
  const y = span(
    usable.map((point) => point[1]),
    SMALLEST.y
  );
  return {
    min: [x.min, y.min],
    max: [x.max, y.max],
    height: Math.max(
      SMALLEST.height,
      ...usable.map((point) => Math.ceil(point[2]) + 2)
    ),
  };
};

/** The box around an outline that is raised to a height. */
export const boundsOf = ({
  walls,
  height,
}: {
  walls: Array<[number, number]>;
  height: number;
}): HallBounds => {
  const xs = walls.map(([x]) => x);
  const ys = walls.map(([, y]) => y);
  return {
    min: [Math.min(...xs), Math.min(...ys)],
    max: [Math.max(...xs), Math.max(...ys)],
    height,
  };
};

/** Two opposite corners of a hall. */
export const cornersOf = ({ min, max, height }: HallBounds): Coordinate3D[] => [
  [...min, 0],
  [...max, height],
];

/** The hall between two opposite corners. */
export const roomBetween = (
  [x0, y0, z0]: Coordinate3D,
  [x1, y1, z1]: Coordinate3D
): HallBounds => ({
  min: [Math.min(x0, x1), Math.min(y0, y1)],
  max: [Math.max(x0, x1), Math.max(y0, y1)],
  height: Math.max(z0, z1),
});

export const isInside = (
  { min, max, height }: HallBounds,
  [x, y, z]: Coordinate3D
): boolean =>
  x >= min[0] && x <= max[0] && y >= min[1] && y <= max[1] && z <= height;
