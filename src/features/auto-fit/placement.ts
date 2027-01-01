/**
 * @file Where the show ends up when it is adapted to the venue.
 */

import isEqual from 'lodash-es/isEqual';
import { getDistance } from 'ol/sphere';

import { findAssignmentBetweenPoints } from '~/algorithms/matching';
import { OriginType } from '~/features/map/types';
import { MAX_DISTANCE_FROM_TAKEOFF_POSITION } from '~/features/mission/constants';
import { normalizeShowOrientation } from '~/features/show/orientation';
import type UAV from '~/model/uav';
import { FlatEarthCoordinateSystem } from '~/utils/geography';
import { euclideanDistance2D } from '~/utils/math';

import { estimateShowCoordinateSystem } from './algorithm';
import type {
  CoordinateSystemFittingProblem,
  PlacedPad,
  ShowPlacement,
} from './types';

/** How far a drone moves, in meters, before the show is fitted again. */
const MOVEMENT_THRESHOLD = 0.05;

/** How far a drone turns, in degrees, before the show is fitted again. */
const TURN_THRESHOLD = 5;

/**
 * Returns whether the drones still stand as they did, apart from the noise of
 * their position and heading.
 */
export const isSameFittingProblem = (
  first: CoordinateSystemFittingProblem,
  second: CoordinateSystemFittingProblem
): boolean =>
  isEqual(first.uavIds, second.uavIds) &&
  isEqual(first.takeoffCoordinates, second.takeoffCoordinates) &&
  isEqual(first.slots, second.slots) &&
  first.uavGPSCoordinates.every(
    (position, index) =>
      getDistance(position, second.uavGPSCoordinates[index]) <
      MOVEMENT_THRESHOLD
  ) &&
  first.uavHeadings.every((heading, index) => {
    const other = second.uavHeadings[index];
    return heading === undefined || other === undefined
      ? heading === other
      : Math.abs(((heading - other + 540) % 360) - 180) < TURN_THRESHOLD;
  });

/** Leaves the given drones out of the problem. */
export const withoutDrones = (
  problem: CoordinateSystemFittingProblem,
  leftOut: ReadonlySet<UAV['id']>
): CoordinateSystemFittingProblem => {
  const isUsed = (_item: unknown, index: number) =>
    !leftOut.has(problem.uavIds[index]);
  return {
    ...problem,
    uavIds: problem.uavIds.filter(isUsed),
    uavGPSCoordinates: problem.uavGPSCoordinates.filter(isUsed),
    uavHeadings: problem.uavHeadings.filter(isUsed),
  };
};

/**
 * Returns the orientation of the show that fits the drones the best, in the
 * precision that the show is configured with.
 */
export const findBestOrientation = (
  problem: CoordinateSystemFittingProblem
): number =>
  // The drones take a negative orientation for a show that is not configured
  Number(
    normalizeShowOrientation(
      estimateShowCoordinateSystem(problem).orientation.toFixed(1)
    )
  );

/**
 * Moves the show onto the drones with the given orientation, and assigns the
 * drones to the takeoff positions like the takeoff area setup does.
 */
export const placeShow = (
  problem: CoordinateSystemFittingProblem,
  orientation: number
): ShowPlacement => {
  const { slots, takeoffCoordinates, uavGPSCoordinates, uavIds } = problem;
  const { origin } = estimateShowCoordinateSystem({
    ...problem,
    fixedOrientation: orientation,
  });
  const system = new FlatEarthCoordinateSystem({
    origin,
    orientation,
    type: OriginType.NWU,
  });
  const uavCoordinates = uavGPSCoordinates.map((position) =>
    system.fromLonLat(position)
  );
  const pads: PlacedPad[] = takeoffCoordinates.map((position, index) => ({
    slot: slots[index],
    position: system.toLonLat(position),
  }));

  for (const [uavIndex, padIndex] of findAssignmentBetweenPoints(
    uavCoordinates,
    takeoffCoordinates,
    {
      distanceFunction: euclideanDistance2D,
      matching: {
        algorithm: 'greedy',
        threshold: MAX_DISTANCE_FROM_TAKEOFF_POSITION,
      },
    }
  )) {
    pads[padIndex].uavId = uavIds[uavIndex];
    pads[padIndex].distance = euclideanDistance2D(
      uavCoordinates[uavIndex],
      takeoffCoordinates[padIndex]
    );
  }

  return { origin, orientation, pads };
};

/** Returns the pad whose drone stands the farthest from it. */
export const getWorstPad = ({ pads }: ShowPlacement) =>
  pads.reduce<PlacedPad | undefined>(
    (worst, pad) =>
      (pad.distance ?? -1) > (worst?.distance ?? -1) ? pad : worst,
    undefined
  );
