import { describe, expect, it } from '@jest/globals';
import { pillarOutline } from '~/features/venue-plan/geometry';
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
});
