/**
 * @file Whether a drone is where it may be, and where the show wants it.
 */

import type {
  HeightRange,
  PlanPoint,
  StageLimits,
} from '~/features/venue-plan/types';
import type { Coordinate3D } from '~/utils/math';

/** How far past a limit a drone is reported, metres: positions wobble. */
const LIMIT_SLACK = 0.2;

/** How far from its path a drone is reported, metres. */
export const OFF_PLAN = 0.3;

/**
 * Reports arrive late, so a drone is compared with where it should have been
 * at any time in the last second. A fast drone would seem off its path
 * otherwise.
 */
const LATENESS = 1;
const LATENESS_STEP = 0.1;

/**
 * Age from which the position of a flying drone is old, seconds. Even a drone
 * that hovers moves by millimetres from one position to the next.
 */
export const OLD_POSITION = 3;

export type LimitProblem =
  | { kind: 'region' }
  | { kind: 'ceiling' }
  | { kind: 'keepOut' | 'tooLow' | 'tooHigh'; name: string };

const distanceToSegment = (
  point: number[],
  from: number[],
  to: number[]
): number => {
  const along = to.map((value, axis) => value - from[axis]);
  const squared = along.reduce((sum, value) => sum + value * value, 0);
  const share =
    squared > 0
      ? along.reduce(
          (sum, value, axis) => sum + value * (point[axis] - from[axis]),
          0
        ) / squared
      : 0;
  const nearest = Math.min(Math.max(share, 0), 1);
  return Math.hypot(
    ...along.map((value, axis) => point[axis] - from[axis] - value * nearest)
  );
};

const isWithin = (outline: PlanPoint[], [x, y]: PlanPoint): boolean => {
  let inside = false;
  for (const [index, [x1, y1]] of outline.entries()) {
    const [x0, y0] = outline.at(index - 1)!;
    if (y0 > y !== y1 > y && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0) {
      inside = !inside;
    }
  }

  return inside;
};

/** Whether a point and those around it, or any of them, are in an area. */
const isIn = (
  area: PlanPoint[][],
  [x, y]: PlanPoint,
  how: 'wholly' | 'partly'
): boolean => {
  const around: PlanPoint[] = [
    [x, y],
    [x - LIMIT_SLACK, y],
    [x + LIMIT_SLACK, y],
    [x, y - LIMIT_SLACK],
    [x, y + LIMIT_SLACK],
  ];
  const isInArea = (point: PlanPoint) =>
    area.some((outline) => isWithin(outline, point));
  return how === 'wholly' ? around.every(isInArea) : around.some(isInArea);
};

const isInRange = ({ from, to }: HeightRange, z: number): boolean =>
  z > (from ?? -Infinity) + LIMIT_SLACK && z < (to ?? Infinity) - LIMIT_SLACK;

/** The first limit of a stage that a flying drone breaks. */
export const findLimitProblem = (
  { region, ceiling, keepOuts, zones }: StageLimits,
  [x, y, z]: Coordinate3D
): LimitProblem | undefined => {
  const point: PlanPoint = [x, y];
  if (region.length > 0 && !isIn(region, point, 'partly')) {
    return { kind: 'region' };
  }

  if (z > ceiling + LIMIT_SLACK) {
    return { kind: 'ceiling' };
  }

  const keepOut = keepOuts.find(
    ({ center, radius, ...range }) =>
      Math.hypot(x - center[0], y - center[1]) < radius - LIMIT_SLACK &&
      isInRange(range, z)
  );
  if (keepOut !== undefined) {
    return { kind: 'keepOut', name: keepOut.name };
  }

  for (const { name, outlines, from, to } of zones) {
    const isInZone = isIn(outlines, point, 'wholly');
    if (isInZone && from !== undefined && z < from - LIMIT_SLACK) {
      return { kind: 'tooLow', name };
    }

    if (isInZone && to !== undefined && z > to + LIMIT_SLACK) {
      return { kind: 'tooHigh', name };
    }
  }

  return undefined;
};

/**
 * How far a drone is from the path that it should have flown lately, metres.
 *
 * @param age - for how long the position has been the same, seconds. It may be
 *        from that long ago, but not from before the age of an old position: a
 *        drone that long in one place is standing there
 */
export const distanceToPlan = (
  position: Coordinate3D,
  planAt: (time: number) => Coordinate3D | undefined,
  time: number,
  age = 0
): number | undefined => {
  let nearest: number | undefined;
  let from = planAt(time);
  for (
    let step = 1;
    from !== undefined &&
    step <= (LATENESS + Math.min(age, OLD_POSITION)) / LATENESS_STEP;
    step++
  ) {
    const to = planAt(Math.max(time - step * LATENESS_STEP, 0));
    if (to !== undefined) {
      nearest = Math.min(
        nearest ?? Infinity,
        distanceToSegment(position, from, to)
      );
    }

    from = to;
  }

  return nearest;
};
