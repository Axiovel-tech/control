/**
 * @file Shapes of a venue plan, in plan coordinates.
 */

import type { PlanPoint, VenuePlanPillar } from './types';

/** Corners of a round pillar's outline. */
const ROUND_SEGMENTS = 24;

/** The outline of a pillar, in plan coordinates. */
export const pillarOutline = ({
  center: [x, y],
  size: [width, depth],
  shape,
}: VenuePlanPillar): PlanPoint[] => {
  const halfX = width / 2;
  const halfY = depth / 2;
  switch (shape) {
    case 'diamond':
      return [
        [x, y + halfY],
        [x + halfX, y],
        [x, y - halfY],
        [x - halfX, y],
      ];

    case 'round':
      return Array.from({ length: ROUND_SEGMENTS }, (_, index) => {
        const angle = (2 * Math.PI * index) / ROUND_SEGMENTS;
        return [x + halfX * Math.cos(angle), y + halfY * Math.sin(angle)];
      });

    default:
      return [
        [x - halfX, y - halfY],
        [x + halfX, y - halfY],
        [x + halfX, y + halfY],
        [x - halfX, y + halfY],
      ];
  }
};
