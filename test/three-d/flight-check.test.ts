import { describe, expect, it } from '@jest/globals';

import {
  distanceToPlan,
  findLimitProblem,
} from '~/features/three-d/flight-check';
import type { PlanPoint, StageLimits } from '~/features/venue-plan/types';
import type { Coordinate3D } from '~/utils/math';

const limits: StageLimits = {
  region: [
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ],
    [
      [10, 0],
      [14, 0],
      [14, 4],
      [10, 4],
    ],
  ],
  ceiling: 8,
  keepOuts: [{ name: 'Lamp', center: [5, 5], radius: 1, from: 6 }],
  zones: [
    {
      name: 'Guests',
      outlines: [
        [
          [0, 0],
          [4, 0],
          [4, 10],
          [0, 10],
        ],
      ],
      from: 3,
      to: 7,
    },
  ],
};

const problemAt = (...position: Coordinate3D) =>
  findLimitProblem(limits, position);

describe('flight limits', () => {
  it('lets drones fly in any part of the area', () => {
    expect(problemAt(8, 8, 4)).toBeUndefined();
    expect(problemAt(13, 2, 4)).toBeUndefined();
    expect(problemAt(10, 2, 4)).toBeUndefined();
  });

  it('forgives the wobble of a position, and no more', () => {
    expect(problemAt(8, 10.1, 8.1)).toBeUndefined();
    expect(problemAt(8, 10.3, 4)).toEqual({ kind: 'region' });
    expect(problemAt(13, 6, 4)).toEqual({ kind: 'region' });
    expect(problemAt(8, 8, 8.3)).toEqual({ kind: 'ceiling' });
  });

  it('knows from which height a keep-out holds', () => {
    expect(problemAt(5, 5, 7)).toEqual({ kind: 'keepOut', name: 'Lamp' });
    expect(problemAt(5, 5, 5)).toBeUndefined();
  });

  it('keeps to the heights of a zone inside it only', () => {
    expect(problemAt(2, 5, 2)).toEqual({ kind: 'tooLow', name: 'Guests' });
    expect(problemAt(2, 5, 7.5)).toEqual({ kind: 'tooHigh', name: 'Guests' });
    expect(problemAt(6, 2, 2)).toBeUndefined();
  });

  it('has no gap where an area was cut in two', () => {
    const half = (x0: number, x1: number): PlanPoint[] => [
      [x0, 0],
      [x1, 0],
      [x1, 10],
      [x0, 10],
    ];
    const cut: StageLimits = {
      ...limits,
      zones: [{ name: 'Guests', outlines: [half(0, 5), half(5, 10)], from: 3 }],
    };

    expect(findLimitProblem(cut, [5, 5, 2])).toEqual({
      kind: 'tooLow',
      name: 'Guests',
    });
  });
});

describe('distance to the plan', () => {
  const planAt = (time: number): Coordinate3D => [2 * time, 0, 3];

  it('does not take a late report for a drone off its path', () => {
    expect(distanceToPlan([9, 0, 3], planAt, 5)).toBeCloseTo(0);
    expect(distanceToPlan([8.9, 0, 3], planAt, 5)).toBeCloseTo(0);
  });

  it('measures how far a drone is beside its path or behind', () => {
    expect(distanceToPlan([9, 0.4, 3], planAt, 5)).toBeCloseTo(0.4);
    expect(distanceToPlan([6, 0, 3], planAt, 5)).toBeCloseTo(2);
  });

  it('compares a position that no longer changes with the time it is from', () => {
    expect(distanceToPlan([4, 0, 3], planAt, 5)).toBeCloseTo(4);
    expect(distanceToPlan([4, 0, 3], planAt, 5, 2.5)).toBeCloseTo(0);
    expect(distanceToPlan([4, 0.5, 3], planAt, 5, 2.5)).toBeCloseTo(0.5);
  });

  it('notices a drone that stays where it is while its path goes on', () => {
    expect(distanceToPlan([0, 0, 3], planAt, 10, 60)).toBeCloseTo(12);
  });

  it('says nothing about a drone without a path', () => {
    expect(distanceToPlan([0, 0, 0], () => undefined, 5)).toBeUndefined();
  });
});
