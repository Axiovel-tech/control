/**
 * @file Laying a venue plan over the cell frame: a rigid fit in the plane,
 * rotation and translation only.
 */

import type {
  CellPoint,
  PlanPoint,
  ReferencePair,
  Registration,
  RegistrationFit,
} from './types';

/** Reference points closer together than this, in metres, give no direction. */
const MIN_SPREAD = 0.05;

/** Cell east on the plan: a quarter turn clockwise from cell north. */
const eastOf = (north: PlanPoint): PlanPoint => [north[1], -north[0]];

const normalize = (vector: PlanPoint): PlanPoint | undefined => {
  const length = Math.hypot(vector[0], vector[1]);
  return Number.isFinite(length) && length > 0
    ? [vector[0] / length, vector[1] / length]
    : undefined;
};

export const planToCell = (
  { origin, north }: Registration,
  point: PlanPoint
): CellPoint => {
  const east = eastOf(north);
  const dx = point[0] - origin[0];
  const dy = point[1] - origin[1];
  return {
    north: dx * north[0] + dy * north[1],
    east: dx * east[0] + dy * east[1],
  };
};

export const cellToPlan = (
  { origin, north }: Registration,
  point: CellPoint
): PlanPoint => {
  const east = eastOf(north);
  return [
    origin[0] + point.north * north[0] + point.east * east[0],
    origin[1] + point.north * north[1] + point.east * east[1],
  ];
};

/** Distance between a plan point and where the cell says it is, metres. */
export const residualOf = (
  registration: Registration,
  { plan, cell }: ReferencePair
): number => {
  const fitted = planToCell(registration, plan);
  return Math.hypot(fitted.north - cell.north, fitted.east - cell.east);
};

/**
 * Direction of cell north on the plan that brings the pairs closest
 * together, or nothing when the pairs are too close to one another to tell.
 */
const fitNorth = (
  pairs: ReferencePair[],
  planCentre: PlanPoint,
  cellCentre: CellPoint
): PlanPoint | undefined => {
  let dot = 0;
  let cross = 0;
  let planSpread = 0;
  let cellSpread = 0;

  for (const { plan, cell } of pairs) {
    // the cell point as it would be drawn north up: east right, north up
    const ax = cell.east - cellCentre.east;
    const ay = cell.north - cellCentre.north;
    const bx = plan[0] - planCentre[0];
    const by = plan[1] - planCentre[1];
    dot += ax * bx + ay * by;
    cross += ax * by - ay * bx;
    planSpread += bx * bx + by * by;
    cellSpread += ax * ax + ay * ay;
  }

  const minSpread = pairs.length * MIN_SPREAD * MIN_SPREAD;
  if (planSpread < minSpread || cellSpread < minSpread) {
    return undefined;
  }

  // "up" of the north-up drawing, turned by the fitted angle
  return normalize([-cross, dot]);
};

/**
 * Fits the plan onto the cell from reference pairs, by least squares.
 *
 * A single pair, or pairs that share one spot, fix the position only; the
 * plan's declared direction of cell north then orients it.
 */
export const fitRegistration = (
  pairs: ReferencePair[],
  cellNorth: PlanPoint
): RegistrationFit | undefined => {
  const count = pairs.length;
  const declaredNorth = normalize(cellNorth);
  if (count === 0) {
    return undefined;
  }

  const planCentre: PlanPoint = [0, 0];
  const cellCentre: CellPoint = { north: 0, east: 0 };
  for (const { plan, cell } of pairs) {
    planCentre[0] += plan[0] / count;
    planCentre[1] += plan[1] / count;
    cellCentre.north += cell.north / count;
    cellCentre.east += cell.east / count;
  }

  const north = fitNorth(pairs, planCentre, cellCentre) ?? declaredNorth;
  if (north === undefined) {
    return undefined;
  }

  const east = eastOf(north);
  const registration: Registration = {
    north,
    origin: [
      planCentre[0] - cellCentre.north * north[0] - cellCentre.east * east[0],
      planCentre[1] - cellCentre.north * north[1] - cellCentre.east * east[1],
    ],
  };

  const residuals = pairs.map((pair) => residualOf(registration, pair));
  const rms = Math.sqrt(
    residuals.reduce((sum, residual) => sum + residual * residual, 0) / count
  );

  return { registration, residuals, rms };
};
