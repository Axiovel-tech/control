/**
 * @file Where drones and the show are in the world of the 3D view.
 */

import { createSelector } from '@reduxjs/toolkit';

import { getOutdoorShowToWorldCoordinateSystemTransformationObject } from '~/features/show/selectors';
import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import {
  getCellFloor,
  getStage,
  getVenuePlan,
  getLastRegistration,
} from '~/features/venue-plan/selectors';
import type {
  Registration,
  VenuePlan,
  VenueStage,
} from '~/features/venue-plan/types';
import type { GPSPosition } from '~/model/geography';
import { getFlatEarthCoordinateTransformer } from '~/selectors/map';
import type { FlatEarthCoordinateSystem } from '~/utils/geography';
import type { Coordinate3D } from '~/utils/math';

import {
  IDENTITY_PLACEMENT,
  place,
  placeCell,
  placeShowOnMap,
  placeShowOnStage,
  type Placement,
  type StageFrame,
} from './frame';

type DronePosition = Pick<GPSPosition, 'lon' | 'lat' | 'ahl'>;

export type World = {
  /** What the world is built around. */
  kind: 'cell' | 'stage' | 'show' | 'map' | 'nowhere';
  /** Whether world coordinates are those of the venue plan. */
  onPlan: boolean;
  /** Undefined while nothing says where on Earth the view is. */
  fromGPS?: (position: DronePosition) => Coordinate3D;
  show: Placement;
  /** The anchor cell; undefined where the anchors have no place. */
  cell?: Placement;
};

const worldOfCell = (
  cellOnMap: FlatEarthCoordinateSystem,
  registration: Registration | undefined,
  cellFloor: number | undefined,
  standing: StageFrame | undefined,
  show: FlatEarthCoordinateSystem | undefined
): World => {
  const cell = placeCell(registration, cellFloor);
  // heights of drones and shows count from where the drones armed
  const flight = { ...cell, floor: standing?.floor ?? 0 };
  return {
    kind: 'cell',
    onPlan: registration !== undefined,
    fromGPS({ lon, lat, ahl }) {
      const [north, east] = cellOnMap.fromLonLat([lon, lat]);
      return place(flight, [north, east, ahl ?? 0]);
    },
    show: show
      ? placeShowOnMap(show, cellOnMap, flight)
      : standing
        ? placeShowOnStage(standing)
        : IDENTITY_PLACEMENT,
    cell,
  };
};

const middleOf = ({ walls }: VenuePlan): StageFrame => {
  const middle = (axis: 0 | 1) => {
    const values = walls.map((point) => point[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };

  return { origin: [middle(0), middle(1)], yawDeg: 0, floor: 0 };
};

/** Where shows stand on a plan: on their stage, else in the middle. */
const standingOn = (plan: VenuePlan, stage?: VenueStage): StageFrame =>
  stage
    ? { origin: stage.origin, yawDeg: stage.yaw, floor: stage.floor }
    : middleOf(plan);

/**
 * The world is the plan, and the show stands where it was made for. The drones
 * stand where they are relative to the show, if the map knows that.
 */
const worldOfStage = (
  standing: StageFrame,
  system: FlatEarthCoordinateSystem | undefined
): World => {
  const show = placeShowOnStage(standing);
  return {
    kind: 'stage',
    onPlan: true,
    fromGPS: system
      ? ({ lon, lat, ahl }) => {
          const [x, y] = system.fromLonLat([lon, lat]);
          return place(show, [x, y, ahl ?? 0]);
        }
      : undefined,
    show,
  };
};

/** The world is the given system itself, turned right-handed if needed. */
const worldOfSystem = (
  system: FlatEarthCoordinateSystem,
  kind: World['kind']
): World => {
  const flip = system.type === 'nwu' ? 1 : -1;
  return {
    kind,
    onPlan: false,
    fromGPS({ lon, lat, ahl }) {
      const [x, y] = system.fromLonLat([lon, lat]);
      return [x, flip * y, ahl ?? 0];
    },
    show: IDENTITY_PLACEMENT,
  };
};

/**
 * The world around the anchor cell when there is one, unless there is a plan
 * that nobody aligned with it. Then the plan is the world, and without one the
 * origin of the show, else that of the map.
 */
export const getWorld = createSelector(
  getCellFrameOnMap,
  getLastRegistration,
  getCellFloor,
  getVenuePlan,
  getStage,
  getOutdoorShowToWorldCoordinateSystemTransformationObject,
  getFlatEarthCoordinateTransformer,
  (cellOnMap, registration, cellFloor, plan, stage, show, map): World => {
    const standing = plan && standingOn(plan, stage);
    if (
      cellOnMap !== undefined &&
      (registration !== undefined || plan === undefined)
    ) {
      return worldOfCell(cellOnMap, registration, cellFloor, standing, show);
    }

    if (standing !== undefined) {
      return worldOfStage(standing, show);
    }

    if (show !== undefined) {
      return worldOfSystem(show, 'show');
    }

    return map === undefined
      ? { kind: 'nowhere', onPlan: false, show: IDENTITY_PLACEMENT }
      : worldOfSystem(map, 'map');
  }
);
