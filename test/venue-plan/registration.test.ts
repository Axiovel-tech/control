import { describe, expect, it } from '@jest/globals';
import {
  cellToPlan,
  fitRegistration,
  planToCell,
} from '~/features/venue-plan/registration';
import type {
  PlanPoint,
  ReferencePair,
  Registration,
} from '~/features/venue-plan/types';

/** La Llotja: cell north runs against plan x, cell east along plan y. */
const LLOTJA_NORTH: PlanPoint = [-1, 0];

/** Box A as planned; the survey puts the origin on A0 and north through A1. */
const BOX_A: PlanPoint[] = [
  [29, 5],
  [13, 4],
  [29, 16.12],
  [13, 17.12],
];

const surveyed = (plan: PlanPoint[]): ReferencePair[] => {
  const length = Math.hypot(plan[1][0] - plan[0][0], plan[1][1] - plan[0][1]);
  const registration: Registration = {
    origin: plan[0],
    north: [
      (plan[1][0] - plan[0][0]) / length,
      (plan[1][1] - plan[0][1]) / length,
    ],
  };
  return plan.map((point) => ({
    plan: point,
    cell: planToCell(registration, point),
  }));
};

describe('venue plan registration', () => {
  it('puts cell east on the office side of La Llotja', () => {
    const registration: Registration = { origin: [29, 5], north: LLOTJA_NORTH };

    expect(planToCell(registration, [28, 5])).toEqual({ north: 1, east: 0 });
    expect(planToCell(registration, [29, 6])).toEqual({ north: 0, east: 1 });
    expect(cellToPlan(registration, { north: 2, east: 3 })).toEqual([27, 8]);
  });

  it('recovers the frame of a surveyed box without residuals', () => {
    const pairs = surveyed(BOX_A);
    const fit = fitRegistration(pairs, LLOTJA_NORTH)!;

    expect(pairs[2].cell.east).toBeGreaterThan(0);
    expect(fit.registration.origin[0]).toBeCloseTo(29, 9);
    expect(fit.registration.origin[1]).toBeCloseTo(5, 9);
    expect(fit.registration.north[0]).toBeCloseTo(-16 / Math.hypot(16, 1), 9);
    expect(fit.registration.north[1]).toBeCloseTo(-1 / Math.hypot(16, 1), 9);
    expect(fit.rms).toBeCloseTo(0, 9);
  });

  it('never mirrors the plan, and shows the misfit instead', () => {
    const mirrored = surveyed(BOX_A).map(({ plan, cell }) => ({
      plan,
      cell: { north: cell.north, east: -cell.east },
    }));
    const fit = fitRegistration(mirrored, LLOTJA_NORTH)!;

    expect(Math.max(...fit.residuals)).toBeGreaterThan(5);
  });

  it('spreads an error of one anchor over the residuals', () => {
    const pairs = surveyed(BOX_A);
    pairs[3].cell.east += 0.4;
    const fit = fitRegistration(pairs, LLOTJA_NORTH)!;

    expect(fit.rms).toBeGreaterThan(0.1);
    expect(fit.rms).toBeLessThan(0.4);
    expect(fit.residuals).toHaveLength(4);
  });

  it('orients the plan by its declared north from a single pair', () => {
    const fit = fitRegistration(
      [{ plan: [21.5, 6.96], cell: { north: 3, east: -1 } }],
      [-2, 0]
    )!;

    expect(fit.registration.north).toEqual([-1, 0]);
    expect(fit.registration.origin[0]).toBeCloseTo(24.5, 9);
    expect(fit.registration.origin[1]).toBeCloseTo(7.96, 9);
    expect(fit.residuals).toEqual([0]);
  });

  it('falls back to the declared north when the pairs share one spot', () => {
    const pair: ReferencePair = {
      plan: [29, 5],
      cell: { north: 0, east: 0 },
    };
    const fit = fitRegistration([pair, pair], LLOTJA_NORTH)!;

    expect(fit.registration).toEqual({ origin: [29, 5], north: [-1, 0] });
  });

  it('has no answer without pairs or without any direction', () => {
    expect(fitRegistration([], LLOTJA_NORTH)).toBeUndefined();
    expect(
      fitRegistration([{ plan: [0, 0], cell: { north: 0, east: 0 } }], [0, 0])
    ).toBeUndefined();
  });
});
