/**
 * @file Finding a spot in the cell from drones standing around it, such as
 * two to four drones set down on the floor around a pillar.
 */

import { getSelectedUAVIds, getUAVById } from '~/features/uavs/selectors';
import { type GPSPosition, isGPSPositionValid } from '~/model/geography';
import { UAVAge } from '~/model/uav';
import type { AppThunk, RootState } from '~/store/reducers';
import type { FlatEarthCoordinateSystem } from '~/utils/geography';

import { getCellFrameOnMap } from './cell-frame';
import { planToCell } from './registration';
import { setVenuePlanLocated, type VenuePlanLocated } from './slice';
import type {
  CellPoint,
  Registration,
  VenuePlan,
  VenuePlanPillar,
} from './types';

export const MIN_LOCATE_DRONES = 2;
export const MAX_LOCATE_DRONES = 4;

/** About 5 Hz for 3 s. */
const SAMPLE_COUNT = 15;
const SAMPLE_INTERVAL_MS = 200;

export type LocateRefusal = 'count' | 'noFrame' | 'noPosition';

export type LocateOutcome =
  | { refusal: LocateRefusal; droneIds?: string[] }
  | { located: VenuePlanLocated; refusal?: undefined };

const mean = (points: CellPoint[]): CellPoint => ({
  north: points.reduce((sum, { north }) => sum + north, 0) / points.length,
  east: points.reduce((sum, { east }) => sum + east, 0) / points.length,
});

const distance = (a: CellPoint, b: CellPoint): number =>
  Math.hypot(a.north - b.north, a.east - b.east);

/**
 * The centre of the drones, each one averaged over its own samples first so
 * that a drone with fewer samples weighs the same, and the largest distance
 * from a drone to that centre. Every drone must have a sample.
 */
export const centreOfDrones = (
  samplesPerDrone: CellPoint[][]
): Omit<VenuePlanLocated, 'droneIds'> => {
  const drones = samplesPerDrone.map(mean);
  const centre = mean(drones);
  return {
    centre,
    spread: Math.max(...drones.map((drone) => distance(drone, centre))),
  };
};

/** The pillar drawn closest to a spot in the cell, and how far it is. */
export const nearestPillar = (
  plan: VenuePlan,
  registration: Registration,
  centre: CellPoint
): { pillar: VenuePlanPillar; offset: number } | undefined => {
  let nearest: { pillar: VenuePlanPillar; offset: number } | undefined;
  for (const pillar of plan.pillars) {
    const offset = distance(planToCell(registration, pillar.center), centre);
    if (nearest === undefined || offset < nearest.offset) {
      nearest = { pillar, offset };
    }
  }

  return nearest;
};

/**
 * The position of a drone that is still reporting and has one; a drone
 * without a fix reports 0, 0.
 */
const usablePositionOf = (
  state: RootState,
  uavId: string
): GPSPosition | undefined => {
  const uav = getUAVById(state, uavId);
  return uav?.age === UAVAge.ACTIVE && isGPSPositionValid(uav.position)
    ? uav.position
    : undefined;
};

const cellPositionOf = (
  state: RootState,
  frame: FlatEarthCoordinateSystem,
  uavId: string
): CellPoint | undefined => {
  const position = usablePositionOf(state, uavId);
  if (position === undefined) {
    return undefined;
  }

  const [north, east] = frame.fromLonLat([position.lon, position.lat]);
  return { north, east };
};

/** Why the selected drones cannot be used, if they cannot. */
export const locateRefusal = (
  state: RootState,
  droneIds: string[]
): LocateOutcome | undefined => {
  if (
    droneIds.length < MIN_LOCATE_DRONES ||
    droneIds.length > MAX_LOCATE_DRONES
  ) {
    return { refusal: 'count' };
  }

  if (getCellFrameOnMap(state) === undefined) {
    return { refusal: 'noFrame' };
  }

  const unplaced = droneIds.filter(
    (id) => usablePositionOf(state, id) === undefined
  );
  return unplaced.length > 0
    ? { refusal: 'noPosition', droneIds: unplaced }
    : undefined;
};

const pause = async (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Samples the positions of the selected drones in the cell for a few
 * seconds and keeps their centre as the located spot. The previous spot is
 * dropped first, so a refused or running retry never leaves it usable.
 */
export const locateSelectedDrones =
  (
    wait: (ms: number) => Promise<void> = pause
  ): AppThunk<Promise<LocateOutcome>> =>
  async (dispatch, getState) => {
    dispatch(setVenuePlanLocated(undefined));
    const droneIds = getSelectedUAVIds(getState());
    const refusal = locateRefusal(getState(), droneIds);
    const frame = getCellFrameOnMap(getState());
    if (refusal !== undefined || frame === undefined) {
      return refusal ?? { refusal: 'noFrame' };
    }

    const samples: CellPoint[][] = droneIds.map(() => []);
    for (let index = 0; index < SAMPLE_COUNT; index++) {
      if (index > 0) {
        await wait(SAMPLE_INTERVAL_MS);
      }

      const state = getState();
      for (const [drone, id] of droneIds.entries()) {
        const point = cellPositionOf(state, frame, id);
        if (point !== undefined) {
          samples[drone].push(point);
        }
      }
    }

    const lost = droneIds.filter((_, drone) => samples[drone].length === 0);
    if (lost.length > 0) {
      return { refusal: 'noPosition', droneIds: lost };
    }

    const located = { ...centreOfDrones(samples), droneIds };
    dispatch(setVenuePlanLocated(located));
    return { located };
  };
