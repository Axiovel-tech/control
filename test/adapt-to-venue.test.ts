import { describe, expect, it } from '@jest/globals';

import {
  findBestOrientation,
  getWorstPad,
  isSameFittingProblem,
  placeShow,
  withoutDrones,
} from '~/features/auto-fit/placement';
import type { CoordinateSystemFittingProblem } from '~/features/auto-fit/types';
import { FlatEarthCoordinateSystem, type LonLat } from '~/utils/geography';
import type { Coordinate2D } from '~/utils/math';

const ORIGIN = [2.1734, 41.3851] as LonLat;

/** Three rows of 3, 3 and 2 pads, 0.8 m apart. */
const PADS: Coordinate2D[] = [
  [0.8, 0.8],
  [0.8, 0],
  [0.8, -0.8],
  [0, 0.8],
  [0, 0],
  [0, -0.8],
  [-0.8, 0.8],
  [-0.8, 0],
];

/** Drones on the given places of a show that is turned by the given angle. */
const createProblem = (
  angle: number,
  places: Coordinate2D[] = PADS
): CoordinateSystemFittingProblem => {
  const system = new FlatEarthCoordinateSystem({
    origin: ORIGIN,
    orientation: angle,
    type: 'nwu',
  });
  return {
    uavIds: places.map((_place, index) => String(index + 1)),
    uavGPSCoordinates: places.map((place) => system.toLonLat(place)),
    uavHeadings: places.map(() => angle),
    takeoffCoordinates: PADS,
    slots: PADS.map((_pad, index) => index),
  };
};

const uavIdsOf = ({ pads }: ReturnType<typeof placeShow>) =>
  pads.map(({ uavId }) => uavId);

describe('placeShow()', () => {
  it('keeps the rotation asked for and says how far the drones stand', () => {
    const problem = createProblem(20);
    const straight = placeShow(problem, 0);
    expect(straight.orientation).toBe(0);
    expect(getWorstPad(straight)?.distance).toBeGreaterThan(0.3);

    const best = placeShow(problem, findBestOrientation(problem));
    expect(best.orientation).toBeCloseTo(20, 1);
    expect(getWorstPad(best)?.distance).toBeLessThan(0.01);
    expect(uavIdsOf(best)).toEqual(problem.uavIds);
  });

  it('leaves a pad empty when its drone is missing', () => {
    const problem = createProblem(0, PADS.slice(1));
    const placement = placeShow(problem, 0);
    expect(uavIdsOf(placement).filter(Boolean)).toHaveLength(7);
    expect(getWorstPad(placement)?.distance).toBeLessThan(0.01);
  });

  it('keeps the slots of a show in which some drones have no pad', () => {
    const problem = createProblem(0);
    const placement = placeShow(
      { ...problem, slots: problem.slots.map((slot) => slot + 3) },
      0
    );
    expect(placement.pads[0]).toMatchObject({ slot: 3, uavId: '1' });
  });

  it('ignores drones that are left out', () => {
    // One drone is missing and a spare one stands right beside the pads
    const problem = createProblem(0, [...PADS.slice(1), [0, 1.6]]);
    const placement = placeShow(withoutDrones(problem, new Set(['8'])), 0);
    expect(uavIdsOf(placement)).toEqual([
      undefined,
      ...problem.uavIds.slice(0, 7),
    ]);
  });
});

describe('findBestOrientation()', () => {
  it('is never negative, which the drones would take for not configured', () => {
    expect(findBestOrientation(createProblem(-1.4))).toBeCloseTo(358.6, 1);
  });
});

describe('isSameFittingProblem()', () => {
  const problem = createProblem(0);
  const withFirstDrone = (place: Coordinate2D, heading = 0) => {
    const other = createProblem(0, [place, ...PADS.slice(1)]);
    return { ...other, uavHeadings: [heading, ...other.uavHeadings.slice(1)] };
  };

  it('overlooks noise', () => {
    const noisy = withFirstDrone([0.82, 0.8], 359);
    expect(isSameFittingProblem(problem, noisy)).toBe(true);
  });

  it.each([
    ['moved', withFirstDrone([0.9, 0.8])],
    ['turned', withFirstDrone([0.8, 0.8], 350)],
    ['left', createProblem(0, PADS.slice(1))],
  ])('notices a drone that %s', (_name, other) => {
    expect(isSameFittingProblem(problem, other)).toBe(false);
  });
});
