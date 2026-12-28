/**
 * @file Two clicks in place: the confirmation for fleet-wide stop commands.
 *
 * The first click arms the button itself; a second click on it within
 * `windowMs` sends the command. A second click sooner than `minGapMs` after
 * the first is ignored, so a reflex double-click leaves the button armed
 * instead of sending. Plain clicks, so it works the same with a mouse, a
 * touchpad tap and a touchscreen, and nothing opens over the screen.
 */

/** How long an armed button waits for the second click */
export const TWO_CLICK_WINDOW_MS = 3000;

/** Second clicks sooner than this after the first are ignored */
export const TWO_CLICK_MIN_GAP_MS = 300;

/** The longer gap for Stop motors, which drops flying drones */
export const TWO_CLICK_MIN_GAP_STOP_MOTORS_MS = 1000;

export type TwoClickTiming = {
  windowMs: number;
  minGapMs: number;
};

/** When the button was armed, or `undefined` when it is not armed */
export type TwoClickState = number | undefined;

export type TwoClickOutcome = 'armed' | 'ignored' | 'fire';

/**
 * What a click at `nowMs` does to a button in `armedAtMs`: arm it, be
 * ignored (too soon after the first click), or send the command.
 */
export const twoClickStep = (
  armedAtMs: TwoClickState,
  nowMs: number,
  { windowMs, minGapMs }: TwoClickTiming
): { outcome: TwoClickOutcome; next: TwoClickState } => {
  if (armedAtMs === undefined || nowMs - armedAtMs > windowMs) {
    return { outcome: 'armed', next: nowMs };
  }

  if (nowMs - armedAtMs < minGapMs) {
    return { outcome: 'ignored', next: armedAtMs };
  }

  return { outcome: 'fire', next: undefined };
};
