/**
 * @file Shapes and small edits of a venue plan, in plan coordinates.
 */

import type { PlanPoint, VenuePlan, VenuePlanPillar } from './types';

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

/** Points picked on the drawing snap to this grid, metres. */
const PICK_STEP = 0.05;

const roundToStep = (value: number): number =>
  Number((Math.round(value / PICK_STEP) * PICK_STEP).toFixed(2));

export const roundToPickGrid = ([x, y]: PlanPoint): PlanPoint => [
  roundToStep(x),
  roundToStep(y),
];

/** The first `P<n>` that no pillar of the plan uses yet. */
export const nextPillarId = (plan: VenuePlan): string => {
  const used = new Set(plan.pillars.map(({ id }) => id));
  let number = plan.pillars.length + 1;
  while (used.has(`P${number}`)) {
    number += 1;
  }

  return `P${number}`;
};

export const withWallCorner = (
  plan: VenuePlan,
  point: PlanPoint
): VenuePlan => ({
  ...plan,
  walls: [...plan.walls, point],
});

/** A new 1 m box pillar centred on the point. */
export const withPillar = (plan: VenuePlan, point: PlanPoint): VenuePlan => ({
  ...plan,
  pillars: [
    ...plan.pillars,
    { id: nextPillarId(plan), center: point, size: [1, 1], shape: 'box' },
  ],
});

export const withOpening = (
  plan: VenuePlan,
  from: PlanPoint,
  to: PlanPoint
): VenuePlan => ({
  ...plan,
  openings: [...plan.openings, { kind: 'door', from, to }],
});

/** The list with the item at `index` replaced. */
export const replaceAt = <T>(items: T[], index: number, item: T): T[] =>
  items.map((current, position) => (position === index ? item : current));

/** The list without the item at `index`. */
export const removeAt = <T>(items: T[], index: number): T[] =>
  items.filter((_, position) => position !== index);
