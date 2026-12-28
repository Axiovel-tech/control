import { describe, expect, test } from '@jest/globals';

import {
  TWO_CLICK_MIN_GAP_MS,
  TWO_CLICK_MIN_GAP_STOP_MOTORS_MS,
  TWO_CLICK_WINDOW_MS,
  twoClickStep,
  type TwoClickState,
  type TwoClickTiming,
} from '~/features/uav-control/two-click';

const timing: TwoClickTiming = {
  windowMs: TWO_CLICK_WINDOW_MS,
  minGapMs: TWO_CLICK_MIN_GAP_MS,
};

/** Clicks at the given times; returns the outcome of each click. */
const clickAt = (times: number[], options = timing) => {
  let state: TwoClickState;
  return times.map((nowMs) => {
    const { outcome, next } = twoClickStep(state, nowMs, options);
    state = next;
    return outcome;
  });
};

describe('two clicks in place', () => {
  test('the first click arms, the second sends', () => {
    expect(clickAt([1000, 2000])).toEqual(['armed', 'fire']);
  });

  test('a second click within 300 ms (a double-click) is ignored and the button stays armed', () => {
    expect(clickAt([1000, 1150, 1600])).toEqual(['armed', 'ignored', 'fire']);
  });

  test('without a second click within 3 s the button reverts, and the next click only arms', () => {
    expect(clickAt([1000, 1000 + TWO_CLICK_WINDOW_MS + 1, 4500])).toEqual([
      'armed',
      'armed',
      'fire',
    ]);
  });

  test('a click exactly at the end of the window still sends', () => {
    expect(clickAt([0, TWO_CLICK_WINDOW_MS])).toEqual(['armed', 'fire']);
  });

  test('after sending, the next click arms again', () => {
    expect(clickAt([0, 500, 900])).toEqual(['armed', 'fire', 'armed']);
  });

  test('Stop motors needs a full second between the clicks', () => {
    const stopMotors = {
      ...timing,
      minGapMs: TWO_CLICK_MIN_GAP_STOP_MOTORS_MS,
    };
    expect(clickAt([0, 400, 900, 1100], stopMotors)).toEqual([
      'armed',
      'ignored',
      'ignored',
      'fire',
    ]);
  });

  test('Escape or a click elsewhere disarms: the next click only arms', () => {
    // The hook disarms by resetting the state to undefined
    let { next } = twoClickStep(undefined, 0, timing);
    expect(next).toBe(0);
    next = undefined;
    expect(twoClickStep(next, 500, timing).outcome).toBe('armed');
  });
});
