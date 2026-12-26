import { describe, expect, it } from '@jest/globals';

import { place } from '~/features/three-d/frame';
import { getWorld } from '~/features/three-d/world';
import type { VenueStage } from '~/features/venue-plan/types';
import { FlatEarthCoordinateSystem } from '~/utils/geography';
import type { Coordinate3D } from '~/utils/math';

import {
  BOX_A_REGISTRATION,
  CELL_ORIGIN,
  cellOnMap,
  squareHall,
} from '../venue-plan/venue-test-store';

const deck: VenueStage = {
  id: 'deck',
  name: 'Deck',
  origin: [16, 2.5],
  yaw: 90,
  floor: 1,
  limits: { region: [], ceiling: 8, keepOuts: [], zones: [] },
};

const show = new FlatEarthCoordinateSystem({
  origin: CELL_ORIGIN,
  type: 'nwu',
  orientation: 30,
});

const expectClose = (actual: Coordinate3D, expected: Coordinate3D) => {
  for (const [axis, value] of expected.entries()) {
    expect(actual[axis]).toBeCloseTo(value, 3);
  }
};

const gpsOf = (x: number, y: number, ahl: number) => {
  const [lon, lat] = show.toLonLat([x, y]);
  return { lon, lat, ahl };
};

describe('world of the 3D view', () => {
  it('puts the show and the drones that fly it on the stage', () => {
    const world = getWorld.resultFunc(
      undefined,
      undefined,
      undefined,
      squareHall(),
      deck,
      show,
      undefined
    );

    expect(world).toMatchObject({ kind: 'stage', onPlan: true });
    expectClose(place(world.show, [2, 0, 3]), [16, 4.5, 4]);
    expectClose(world.fromGPS!(gpsOf(2, 0, 3)), [16, 4.5, 4]);
  });

  it('stands a show in the middle of a plan without stages', () => {
    const world = getWorld.resultFunc(
      undefined,
      undefined,
      undefined,
      squareHall(),
      undefined,
      undefined,
      undefined
    );

    expectClose(place(world.show, [0, 0, 0]), [10, 10, 0]);
    expect(world.fromGPS).toBeUndefined();
  });

  it('believes the anchors only once the plan is aligned with them', () => {
    const worldWith = (registration?: typeof BOX_A_REGISTRATION) =>
      getWorld.resultFunc(
        cellOnMap,
        registration,
        undefined,
        squareHall(),
        deck,
        show,
        undefined
      );

    expect(worldWith()).toMatchObject({ kind: 'stage', onPlan: true });
    const aligned = worldWith(BOX_A_REGISTRATION);
    expect(aligned).toMatchObject({ kind: 'cell', onPlan: true });
    const [lon, lat] = CELL_ORIGIN;
    expectClose(aligned.fromGPS!({ lon, lat, ahl: 2 }), [
      ...BOX_A_REGISTRATION.origin,
      // two metres over the deck, which is one metre high
      3,
    ]);
    expect(aligned.show.floor).toBe(1);
    expectClose(place(aligned.cell!, [0, 0, 2]), [
      ...BOX_A_REGISTRATION.origin,
      2,
    ]);
  });

  it('hangs the anchors as high over the floor as the alignment says', () => {
    const { cell } = getWorld.resultFunc(
      cellOnMap,
      BOX_A_REGISTRATION,
      0.5,
      squareHall(),
      deck,
      show,
      undefined
    );

    expectClose(place(cell!, [0, 0, 4]), [...BOX_A_REGISTRATION.origin, 4.5]);
  });

  it('puts a show without a place on the map on its stage', () => {
    const world = getWorld.resultFunc(
      cellOnMap,
      BOX_A_REGISTRATION,
      undefined,
      squareHall(),
      deck,
      undefined,
      undefined
    );

    expectClose(place(world.show, [2, 0, 3]), [16, 4.5, 4]);
  });

  it('is not the plan when there is none', () => {
    const world = getWorld.resultFunc(
      cellOnMap,
      undefined,
      undefined,
      undefined,
      undefined,
      show,
      undefined
    );

    expect(world).toMatchObject({ kind: 'cell', onPlan: false });
  });
});
