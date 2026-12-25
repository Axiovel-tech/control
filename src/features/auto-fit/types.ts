import type { OriginType } from '~/features/map/types';
import type { LonLat } from '~/utils/geography';
import type { Coordinate2D } from '~/utils/math';

export type CoordinateSystemFittingProblem = {
  uavIds: string[];
  uavGPSCoordinates: LonLat[];
  uavHeadings: Array<number | undefined>;
  takeoffCoordinates: Coordinate2D[];

  /** Orientation of the show to keep; it is fitted as well when omitted */
  fixedOrientation?: number;
};

export type CoordinateSystemEstimate = {
  origin: LonLat;
  orientation: number;
  type: OriginType;
};
