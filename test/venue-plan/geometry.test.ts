import { describe, expect, it } from '@jest/globals';
import {
  nextPillarId,
  pillarOutline,
  removeAt,
  replaceAt,
  roundToPickGrid,
  withOpening,
  withPillar,
  withWallCorner,
} from '~/features/venue-plan/geometry';
import { createEmptyVenuePlan } from '~/features/venue-plan/plan-file';
import type { VenuePlanPillar } from '~/features/venue-plan/types';

describe('venue plan geometry', () => {
  it('outlines boxes, diamonds and round pillars', () => {
    const pillar: VenuePlanPillar = { id: 'P', center: [2, 3], size: [2, 4] };

    expect(pillarOutline(pillar)).toEqual([
      [1, 1],
      [3, 1],
      [3, 5],
      [1, 5],
    ]);
    expect(pillarOutline({ ...pillar, shape: 'diamond' })).toEqual([
      [2, 5],
      [3, 3],
      [2, 1],
      [1, 3],
    ]);
    const round = pillarOutline({ ...pillar, shape: 'round' });
    expect(round).toHaveLength(24);
    expect(round[0]).toEqual([3, 3]);
  });

  it('snaps picked points to 5 cm', () => {
    expect(roundToPickGrid([1.024, -3.076])).toEqual([1, -3.1]);
    expect(roundToPickGrid([12.3456, 0.026])).toEqual([12.35, 0.05]);
  });

  it('adds corners, pillars and openings at picked points', () => {
    let plan = createEmptyVenuePlan('Hall');
    plan = withWallCorner(plan, [5, 25]);
    plan = withPillar(plan, [10, 10]);
    plan = withPillar(
      { ...plan, pillars: [{ ...plan.pillars[0], id: 'P2' }] },
      [4, 4]
    );
    plan = withOpening(plan, [0, 1], [0, 3]);

    expect(plan.walls.at(-1)).toEqual([5, 25]);
    expect(plan.pillars.map(({ id }) => id)).toEqual(['P2', 'P3']);
    expect(plan.pillars[1]).toEqual({
      id: 'P3',
      center: [4, 4],
      size: [1, 1],
      shape: 'box',
    });
    expect(plan.openings).toEqual([{ kind: 'door', from: [0, 1], to: [0, 3] }]);
    expect(nextPillarId(plan)).toBe('P4');
  });

  it('replaces and removes rows', () => {
    expect(replaceAt([1, 2, 3], 1, 9)).toEqual([1, 9, 3]);
    expect(removeAt([1, 2, 3], 0)).toEqual([2, 3]);
  });
});
