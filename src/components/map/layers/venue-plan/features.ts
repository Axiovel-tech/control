import OLFeature from 'ol/Feature';
import { LineString, Point, Polygon } from 'ol/geom';

import { planToCell } from '~/features/venue-plan/registration';
import type {
  CellPoint,
  PlanPoint,
  Registration,
  VenuePlan,
  VenuePlanPillar,
} from '~/features/venue-plan/types';

export type VenuePlanFeatureKind =
  | 'wall'
  | 'entrance'
  | 'opening'
  | 'pillar'
  | 'line'
  | 'reference'
  | 'located';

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

export type VenuePlanLayerContent = {
  plan: VenuePlan;
  registration: Registration;
  /** The cell points the operator's reference points were measured at. */
  references: CellPoint[];
  located?: CellPoint;
};

/**
 * Creates the features of the venue plan on the map, each with its `kind`
 * and, for pillars, the pillar id as `text`.
 *
 * The features deliberately carry no identifier: like the venue grid they
 * are decoration, and identified features are what the selection logic and
 * the E2E map probe treat as things the operator can act on.
 */
export const createVenuePlanFeatures = (
  { plan, registration, references, located }: VenuePlanLayerContent,
  cellToMap: (point: CellPoint) => number[]
): OLFeature[] => {
  const toMap = (point: PlanPoint) =>
    cellToMap(planToCell(registration, point));
  const feature = (
    kind: VenuePlanFeatureKind,
    geometry: LineString | Point | Polygon,
    text?: string
  ) => new OLFeature({ geometry, kind, text });

  return [
    feature('wall', new LineString([...plan.walls, plan.walls[0]].map(toMap))),
    ...plan.lines.map(({ points }) =>
      feature('line', new LineString(points.map(toMap)))
    ),
    ...plan.openings.map(({ kind, from, to }) =>
      feature(
        kind === 'entrance' ? 'entrance' : 'opening',
        new LineString([toMap(from), toMap(to)])
      )
    ),
    ...plan.pillars.map((pillar) => {
      const outline = pillarOutline(pillar);
      return feature(
        'pillar',
        new Polygon([[...outline, outline[0]].map(toMap)]),
        pillar.id
      );
    }),
    ...references.map((point) =>
      feature('reference', new Point(cellToMap(point)))
    ),
    ...(located === undefined
      ? []
      : [feature('located', new Point(cellToMap(located)))]),
  ];
};
