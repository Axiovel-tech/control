/**
 * @file The one coordinate frame of the 3D view, and how everything gets
 * into it.
 *
 * World coordinates are those of the venue plan: metres, x to the right and y
 * up on paper, z up from the floor of the hall. Without a plan the world is
 * the anchor cell seen from above, x along cell north and y along cell west.
 * The world is right-handed; three.js wants y up, see `worldToScene()`.
 */

import { cellToPlan } from '~/features/venue-plan/registration';
import type { Registration } from '~/features/venue-plan/types';
import type { FlatEarthCoordinateSystem } from '~/utils/geography';
import type { Coordinate2D, Coordinate3D } from '~/utils/math';

/**
 * Where a horizontal frame lies in the world. The axes are the images of the
 * unit vectors, so a left-handed frame such as north-east is placed without
 * special treatment.
 */
export type Placement = {
  origin: Coordinate2D;
  xAxis: Coordinate2D;
  yAxis: Coordinate2D;
  /** World height of the frame's z = 0, metres. */
  floor: number;
};

/** Where a stage puts the frame of its shows in the venue. */
export type StageFrame = {
  origin: Coordinate2D;
  /** Direction of show +x, degrees counterclockwise from venue +x. */
  yawDeg: number;
  floor: number;
};

export const IDENTITY_PLACEMENT: Placement = {
  origin: [0, 0],
  xAxis: [1, 0],
  yAxis: [0, 1],
  floor: 0,
};

export const place = (
  { origin, xAxis, yAxis, floor }: Placement,
  [x, y, z]: Coordinate3D
): Coordinate3D => [
  origin[0] + x * xAxis[0] + y * yAxis[0],
  origin[1] + x * xAxis[1] + y * yAxis[1],
  z + floor,
];

/** Placement of the affine map that takes the given points of the plane. */
const placementOf = (
  transform: (point: Coordinate2D) => Coordinate2D,
  floor: number
): Placement => {
  const origin = transform([0, 0]);
  const axis = (point: Coordinate2D): Coordinate2D => {
    const image = transform(point);
    return [image[0] - origin[0], image[1] - origin[1]];
  };

  return { origin, xAxis: axis([1, 0]), yAxis: axis([0, 1]), floor };
};

/**
 * Placement of the anchor cell, whose coordinates are north and east.
 *
 * @param floor - height of the cell's zero above the floor of the hall
 */
export const placeCell = (
  registration: Registration | undefined,
  floor = 0
): Placement =>
  placementOf(
    ([north, east]) =>
      registration ? cellToPlan(registration, { north, east }) : [north, -east],
    floor
  );

/**
 * Placement of a show from where the map says it is, relative to the anchor
 * cell the drones are positioned in.
 */
export const placeShowOnMap = (
  show: FlatEarthCoordinateSystem,
  cellOnMap: FlatEarthCoordinateSystem,
  cell: Placement
): Placement =>
  placementOf((point) => {
    const [north, east] = cellOnMap.fromLonLat(show.toLonLat(point));
    const [x, y] = place(cell, [north, east, 0]);
    return [x, y];
  }, cell.floor);

/** Placement of a show from the stage it was made for. */
export const placeShowOnStage = ({
  origin,
  yawDeg,
  floor,
}: StageFrame): Placement => {
  const yaw = (yawDeg * Math.PI) / 180;
  return {
    origin,
    xAxis: [Math.cos(yaw), Math.sin(yaw)],
    yAxis: [-Math.sin(yaw), Math.cos(yaw)],
    floor,
  };
};

/** World to three.js, the convention venue models are exported in. */
export const worldToScene = ([x, y, z]: Coordinate3D): Coordinate3D => [
  x,
  z,
  -y,
];

export const sceneToWorld = ([x, y, z]: Coordinate3D): Coordinate3D => [
  x,
  -z,
  y,
];
