import type { PlanPoint } from '~/features/venue-plan/types';

/** Whole centimetres from metres. */
export const toCm = (metres: number): number => Math.round(metres * 100);

/** Metres with centimetre precision. */
export const toM = (metres: number): string => metres.toFixed(2);

export const formatPlanPoint = ([x, y]: PlanPoint): string =>
  `(${toM(x)}, ${toM(y)})`;

export const formatDegrees = (degrees: number): string =>
  `${degrees > 0 ? '+' : ''}${degrees.toFixed(1)}`;
