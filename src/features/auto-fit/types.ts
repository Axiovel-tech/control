import type { OriginType } from '~/features/map/types';
import type UAV from '~/model/uav';
import type { LonLat } from '~/utils/geography';
import type { Coordinate2D } from '~/utils/math';

export type CoordinateSystemFittingProblem = {
  uavIds: string[];
  uavGPSCoordinates: LonLat[];
  uavHeadings: Array<number | undefined>;
  takeoffCoordinates: Coordinate2D[];
  /** Mission slot of each takeoff position */
  slots: number[];

  /** Orientation of the show to keep; it is fitted as well when omitted */
  fixedOrientation?: number;
};

export type CoordinateSystemEstimate = {
  origin: LonLat;
  orientation: number;
  type: OriginType;
};

/** A takeoff position of the show, and the drone that would start from it. */
export type PlacedPad = {
  slot: number;
  position: LonLat;
  uavId?: UAV['id'];
  /** Distance of the drone from the takeoff position, in meters */
  distance?: number;
};

/** The show, moved onto the drones. */
export type ShowPlacement = {
  origin: LonLat;
  orientation: number;
  pads: PlacedPad[];
};
