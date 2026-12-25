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

/** What is measured before the detail is judged, whichever comes first. */
const FRAMES_TO_JUDGE = 90;
const TIME_TO_JUDGE = 3000;

/** Fewest frames that say anything: a single one can be a pause. */
const FEWEST_FRAMES = 5;

/** Median time between frames above which medium is too much, ms. */
const TOO_SLOW = 28;

const isTooSlow = (frameTimes: number[]): boolean => {
  const sorted = [...frameTimes].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] > TOO_SLOW;
};

/** Finds out once whether the computer keeps up with medium detail. */
export class SpeedCheck {
  private readonly frameTimes: number[] = [];
  private total = 0;

  /** Takes the time of a frame, in ms. Answers when it has seen enough. */
  add(frameTime: number): 'fine' | 'slow' | undefined {
    this.frameTimes.push(frameTime);
    this.total += frameTime;
    const { length } = this.frameTimes;
    const isEnough =
      length >= FRAMES_TO_JUDGE ||
      (length >= FEWEST_FRAMES && this.total >= TIME_TO_JUDGE);
    if (!isEnough) {
      return undefined;
    }

    return isTooSlow(this.frameTimes) ? 'slow' : 'fine';
  }
}
