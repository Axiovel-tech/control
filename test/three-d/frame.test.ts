import { describe, expect, it } from '@jest/globals';

import {
  IDENTITY_PLACEMENT,
  type Placement,
  place,
  placeCell,
  placeShowOnMap,
  placeShowOnStage,
  sceneToWorld,
  worldToScene,
} from '~/features/three-d/frame';
import type { Registration } from '~/features/venue-plan/types';
import {
  FlatEarthCoordinateSystem,
  type Latitude,
  type LonLat,
  type Longitude,
} from '~/utils/geography';
import type { Coordinate3D } from '~/utils/math';

const HALL: LonLat = [2.1836 as Longitude, 41.3829 as Latitude];

/** Cell origin on plan point (29, 5), cell north against plan x. */
const LLOTJA: Registration = { origin: [29, 5], north: [-1, 0] };

const cellOnMap = new FlatEarthCoordinateSystem({ origin: HALL, type: 'neu' });

const expectClose = (actual: Coordinate3D, expected: Coordinate3D) => {
  for (const [axis, value] of expected.entries()) {
    expect(actual[axis]).toBeCloseTo(value, 5);
  }
};

const handedness = ({ xAxis, yAxis }: Placement) =>
  xAxis[0] * yAxis[1] - xAxis[1] * yAxis[0];

describe('frame of the 3D view', () => {
  it('draws the cell from above, not mirrored, when there is no plan', () => {
    const cell = placeCell(undefined);

    expectClose(place(cell, [3, 0, 1]), [3, 0, 1]);
    expectClose(place(cell, [0, 2, 1]), [0, -2, 1]);
  });

  it('puts the cell where the plan is aligned to it', () => {
    const cell = placeCell(LLOTJA, 0.25);

    expectClose(place(cell, [0, 0, 0]), [29, 5, 0.25]);
    expectClose(place(cell, [2, 3, 1]), [27, 8, 1.25]);
  });

  it('turns a show counterclockwise by the yaw of its stage', () => {
    const show = placeShowOnStage({ origin: [16, 2.5], yawDeg: 90, floor: 1 });

    expectClose(place(show, [2, 0, 3]), [16, 4.5, 4]);
    expectClose(place(show, [0, 2, 3]), [14, 2.5, 4]);
  });

  it('puts a drone flying its plan on the played show', () => {
    const cell = placeCell(LLOTJA, 0.25);
    const show = new FlatEarthCoordinateSystem({
      origin: cellOnMap.toLonLat([6, 4]),
      orientation: 37,
      type: 'nwu',
    });
    const played = placeShowOnMap(show, cellOnMap, cell);

    for (const point of [
      [0, 0, 1],
      [3, -2, 2.5],
      [-4, 5, 4],
    ] as Coordinate3D[]) {
      const [north, east] = cellOnMap.fromLonLat(
        show.toLonLat([point[0], point[1]])
      );
      expectClose(place(played, point), place(cell, [north, east, point[2]]));
    }
  });

  it('never mirrors a show', () => {
    const show = new FlatEarthCoordinateSystem({
      origin: HALL,
      orientation: 118,
      type: 'nwu',
    });

    for (const registration of [undefined, LLOTJA]) {
      expect(
        handedness(placeShowOnMap(show, cellOnMap, placeCell(registration)))
      ).toBeCloseTo(1, 5);
    }

    expect(
      handedness(placeShowOnStage({ origin: [0, 0], yawDeg: 200, floor: 0 }))
    ).toBeCloseTo(1, 5);
  });

  it('points a show with north as its x axis to cell north', () => {
    const show = new FlatEarthCoordinateSystem({
      origin: HALL,
      orientation: 0,
      type: 'nwu',
    });
    const played = placeShowOnMap(show, cellOnMap, placeCell(LLOTJA));

    expectClose(place(played, [1, 0, 0]), [28, 5, 0]);
    expectClose(place(played, [0, 1, 0]), [29, 4, 0]);
  });

  it('keeps up as up in three.js and comes back unchanged', () => {
    expect(worldToScene([1, 2, 3])).toEqual([1, 3, -2]);
    expect(sceneToWorld(worldToScene([1, 2, 3]))).toEqual([1, 2, 3]);
    expect(place(IDENTITY_PLACEMENT, [1, 2, 3])).toEqual([1, 2, 3]);
  });
});
