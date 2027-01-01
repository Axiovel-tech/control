import type { PlanPoint } from '~/features/venue-plan/types';

/** Whole centimetres from metres. */
export const toCm = (metres: number): number => Math.round(metres * 100);

/** Metres with centimetre precision. */
export const toM = (metres: number): string => metres.toFixed(2);

export const formatPlanPoint = ([x, y]: PlanPoint): string =>
  `(${toM(x)}, ${toM(y)})`;

/** Anchors by their names, such as `A0, A4`. */
export const nameAnchors = (slots: number[], separator = ', '): string =>
  slots.map((slot) => `A${slot}`).join(separator);

export const formatDegrees = (degrees: number): string =>
  `${degrees > 0 ? '+' : ''}${degrees.toFixed(1)}`;

/**
 * The number typed in a field, with a comma or a point as the decimal
 * separator; undefined while the text is not a number.
 */
export const parseDecimal = (text: string): number | undefined => {
  const trimmed = text.trim().replace(',', '.');
  const number = Number(trimmed);
  return trimmed === '' || !Number.isFinite(number) ? undefined : number;
};

/** For texts that hold words of a file: React escapes them already. */
export const verbatim = { interpolation: { escapeValue: false } };
