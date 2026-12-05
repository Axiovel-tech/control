/**
 * @file The venue plan: a top-down drawing of a hall that is laid over the
 * anchor cell on the map.
 *
 * Plan coordinates are metres on paper: x to the right, y up. A plan reaches
 * the cell frame by a rotation and a translation only, never a mirror image,
 * so cell east is always a quarter turn clockwise from cell north on paper.
 */

/** A point in plan coordinates: x to the right, y up, metres. */
export type PlanPoint = [number, number];

/** A horizontal point in the cell frame, metres. */
export type CellPoint = {
  north: number;
  east: number;
};

/** A gap in a wall, such as the entrance, a door or a window. */
export type VenuePlanOpening = {
  /** `entrance` is drawn apart from the other kinds. */
  kind: string;
  from: PlanPoint;
  to: PlanPoint;
  label?: string;
};

/** `diamond` has its corners on the plan axes; a missing shape is a box. */
export type VenuePlanPillarShape = 'box' | 'diamond' | 'round';

export type VenuePlanPillar = {
  id: string;
  label?: string;
  center: PlanPoint;
  /** Width along plan x and depth along plan y, metres. */
  size: PlanPoint;
  shape?: VenuePlanPillarShape;
};

/** A line that is not a wall, such as the edge of a balcony overhead. */
export type VenuePlanLine = {
  kind: string;
  points: PlanPoint[];
};

export type VenuePlan = {
  format: 'axio-venue-plan';
  version: 1;
  /** Name of the venue as survey profiles refer to it. */
  id: string;
  name: string;
  /**
   * Direction of cell north (cell +x) in plan coordinates. It orients the
   * plan while fewer than two reference pairs are known.
   */
  cellNorth: PlanPoint;
  /** Corners of the hall outline; the last one joins the first. */
  walls: PlanPoint[];
  openings: VenuePlanOpening[];
  pillars: VenuePlanPillar[];
  lines: VenuePlanLine[];
};

/** A spot known both on the plan and in the cell frame. */
export type ReferencePair = {
  plan: PlanPoint;
  cell: CellPoint;
};

/** Where the cell frame lies on the plan. */
export type Registration = {
  /** Plan coordinates of the cell origin. */
  origin: PlanPoint;
  /** Unit vector of cell north in plan coordinates. */
  north: PlanPoint;
};

export type RegistrationFit = {
  registration: Registration;
  /** Distance between the two halves of each pair after the fit, metres. */
  residuals: number[];
  rms: number;
};
