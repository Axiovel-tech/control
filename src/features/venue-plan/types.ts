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
  /** Stable identifier of the drawing. */
  id: string;
  name: string;
  /**
   * Display orientation hint in plan coordinates, defaulting to page up.
   */
  cellNorth: PlanPoint;
  /** Corners of the hall outline; the last one joins the first. */
  walls: PlanPoint[];
  openings: VenuePlanOpening[];
  pillars: VenuePlanPillar[];
  lines: VenuePlanLine[];
};

/** Heights over the floor of the hall, metres; a missing end is open. */
export type HeightRange = { from?: number; to?: number };

/** What the shows of a stage keep to, in plan coordinates. */
export type StageLimits = {
  /** Outlines that together are the area to fly in. */
  region: PlanPoint[][];
  /** Highest point over the floor of the hall, metres. */
  ceiling: number;
  keepOuts: Array<
    HeightRange & { name: string; center: PlanPoint; radius: number }
  >;
  /** Areas with a floor or a ceiling of their own. */
  zones: Array<HeightRange & { name: string; outlines: PlanPoint[][] }>;
};

/** A place in the venue that shows are made for. */
export type VenueStage = {
  id: string;
  name: string;
  /** Plan coordinates of the origin of the show. */
  origin: PlanPoint;
  /** Direction of show x, degrees counterclockwise from plan x. */
  yaw: number;
  /** Height of the show's zero over the floor of the hall, metres. */
  floor: number;
  limits: StageLimits;
};

export type HallTextureSize = 'full' | 'half';

/** The model of a hall, whose files are kept outside the store. */
export type VenueHall = {
  /** Path of the compressed glTF model in the package. */
  model: string;
  textures: HallTextureSize[];
  /** Exposure that shows the baked light as it was meant. */
  exposure: number;
};

/** Where the anchors of a cell stand in the venue. */
export type VenueAnchors = {
  /** Says which layout or survey these places are from. */
  name: string;
  places: Array<{
    /** The anchor's slot in its cell, 0 for A0. */
    slot: number;
    plan: PlanPoint;
    /** Metres over the floor of the hall. */
    height: number;
  }>;
};

/** A venue that came as a package with a 3D hall. */
export type Venue = {
  id: string;
  name: string;
  /** Names the content of the package. */
  revision: string;
  hall: VenueHall;
  stages: VenueStage[];
  anchors?: VenueAnchors;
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
