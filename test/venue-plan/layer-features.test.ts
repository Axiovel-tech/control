import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { LineString, Point, Polygon } from 'ol/geom';

import {
  createVenuePlanFeatures,
  pillarOutline,
} from '~/components/map/layers/venue-plan/features';
import { parseVenuePlan } from '~/features/venue-plan/plan-file';
import { planToCell } from '~/features/venue-plan/registration';
import type { CellPoint, VenuePlanPillar } from '~/features/venue-plan/types';

import { BOX_A_REGISTRATION } from './venue-test-store';

const LLOTJA = parseVenuePlan(
  readFileSync(
    path.join(__dirname, 'fixtures/llotja-salo-contractacions.venue-plan.json'),
    'utf8'
  )
);

/** The map is the cell, east right and north up, to read the output. */
const cellToMap = ({ north, east }: CellPoint) => [east, north];

describe('venue plan map features', () => {
  const features = createVenuePlanFeatures(
    {
      plan: LLOTJA,
      registration: BOX_A_REGISTRATION,
      references: [{ north: 7.5, east: 2 }],
      located: { north: 7.6, east: 1.9 },
    },
    cellToMap
  );
  const kinds = features.map((feature) => feature.get('kind'));
  const ofKind = (kind: string) =>
    features.filter((feature) => feature.get('kind') === kind);

  it('draws every part of the plan once, with no ids', () => {
    expect(kinds.filter((kind) => kind === 'wall')).toHaveLength(1);
    expect(ofKind('entrance')).toHaveLength(1);
    expect(ofKind('opening')).toHaveLength(11);
    expect(ofKind('line')).toHaveLength(3);
    expect(ofKind('pillar').map((feature) => feature.get('text'))).toEqual([
      'P1',
      'P2',
      'P3',
      'P4',
    ]);
    expect(ofKind('reference')).toHaveLength(1);
    expect(ofKind('located')).toHaveLength(1);
    expect(features.every((feature) => feature.getId() === undefined)).toBe(
      true
    );
  });

  it('brings the plan onto the cell through the registration', () => {
    const wall = ofKind('wall')[0].getGeometry() as LineString;
    const corner = planToCell(BOX_A_REGISTRATION, LLOTJA.walls[1]);

    expect(wall.getCoordinates()).toHaveLength(5);
    expect(wall.getCoordinates()[1][0]).toBeCloseTo(corner.east, 9);
    expect(wall.getCoordinates()[1][1]).toBeCloseTo(corner.north, 9);
    expect(wall.getCoordinates()[4]).toEqual(wall.getCoordinates()[0]);

    const located = ofKind('located')[0].getGeometry() as Point;
    expect(located.getCoordinates()).toEqual([1.9, 7.6]);

    const pillar = ofKind('pillar')[1].getGeometry() as Polygon;
    expect(pillar.getCoordinates()[0]).toHaveLength(5);
  });

  it('leaves out the located spot until there is one', () => {
    const plain = createVenuePlanFeatures(
      {
        plan: LLOTJA,
        registration: BOX_A_REGISTRATION,
        references: [],
      },
      cellToMap
    );

    expect(plain.some((feature) => feature.get('kind') === 'located')).toBe(
      false
    );
  });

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
