/**
 * @file What the show file plans in height: the pad each slot starts from
 * and the lowest height the show flies at once it has climbed.
 */

import type { Trajectory } from '@skybrush/show-format';

import { evaluateBezier } from '~/features/show/gdm/preview';

import { CLIMB_TOLERANCE_M } from './constants';

const SAMPLES_PER_SEGMENT = 8;

/** The planned heights along a trajectory, in time order. */
export function plannedHeights({ points }: Trajectory): number[] {
  const heights = [points[0][1][2]];
  for (const [, end, controls] of points.slice(1)) {
    const curve = [
      heights.at(-1)!, // never empty: it starts with the first point
      ...(controls ?? []).map((control) => control[2]),
      end[2],
    ];
    for (let i = 1; i < SAMPLES_PER_SEGMENT; i++) {
      heights.push(evaluateBezier(curve, i / SAMPLES_PER_SEGMENT)[0]);
    }
    heights.push(end[2]);
  }
  return heights;
}

/** The index where a list of heights first stops climbing. */
const endOfClimb = (heights: readonly number[]): number => {
  let top = 0;
  for (const [index, height] of heights.entries()) {
    if (height > heights[top]) {
      top = index;
    } else if (height < heights[top] - CLIMB_TOLERANCE_M) {
      break;
    }
  }
  return top;
};

/** The lowest planned height between the first climb and the last descent. */
export function lowestAfterClimb(heights: readonly number[]): number {
  const start = endOfClimb(heights);
  const end = heights.length - 1 - endOfClimb([...heights].reverse());
  return Math.min(...heights.slice(start, end + 1));
}

export type PlannedShowHeights = {
  /** The planned pad height by slot; absent for a slot without trajectory. */
  pads: Array<number | undefined>;
  /** The lowest height any drone flies at after its climb. */
  lowest?: number;
};

export function plannedShowHeights(
  trajectories: ReadonlyArray<Trajectory | undefined>
): PlannedShowHeights {
  const heights = trajectories.map(
    (trajectory) => trajectory && plannedHeights(trajectory)
  );
  const lowest = heights.flatMap((list) =>
    list === undefined ? [] : [lowestAfterClimb(list)]
  );
  return {
    pads: heights.map((list) => list?.[0]),
    ...(lowest.length === 0 ? {} : { lowest: Math.min(...lowest) }),
  };
}
