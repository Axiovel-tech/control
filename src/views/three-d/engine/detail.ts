import type { ThreeDDetail } from '~/features/settings/types';

export type DetailLevel = Exclude<ThreeDDetail, 'auto'>;

type DetailParameters = {
  maxPixelRatio: number;
  antialias: boolean;
  /** Whether the lights of the drones show as reflections in the hall. */
  reflections: boolean;
};

export const DETAIL: Record<DetailLevel, DetailParameters> = {
  low: { maxPixelRatio: 1, antialias: false, reflections: false },
  medium: { maxPixelRatio: 1.5, antialias: true, reflections: true },
  high: { maxPixelRatio: 2, antialias: true, reflections: true },
};

/** Consecutive frames that are measured before the detail is judged. */
export const FRAMES_TO_JUDGE = 90;

/** Median time between frames above which medium is too much, ms. */
const TOO_SLOW = 28;

/** Gaps longer than this are pauses between animations, not slow frames. */
export const LONGEST_FRAME = 250;

export const isTooSlow = (frameTimes: number[]): boolean => {
  const sorted = [...frameTimes].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] > TOO_SLOW;
};
