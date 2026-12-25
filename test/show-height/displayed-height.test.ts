import { beforeEach, describe, expect, jest, test } from '@jest/globals';

jest.mock('~/message-hub', () => ({ __esModule: true, default: {} }));
// an ES module, which the CommonJS transform of the tests cannot load
jest.mock('delay', () => ({ __esModule: true, default: jest.fn() }));
jest.mock(
  'config',
  () => ({
    __esModule: true,
    default: { optimizeForSingleUAV: {}, optimizeUIForTouch: {} },
  }),
  { virtual: true }
);
jest.mock('~/error-handling', () => ({
  errorToString: String,
  handleError: jest.fn(),
}));

import { clearServerFeatures } from '~/features/servers/slice';
import {
  confirmShowHeight,
  changeStageHeight,
  startShowHeightOver,
} from '~/features/show-height/actions';
import {
  createSingleUAVStatusSummarySelector,
  getDisplayedHeightByUavId,
} from '~/features/uavs/selectors';
import { updateUAVs } from '~/features/uavs/slice';
import type { StoredUAV } from '~/features/uavs/types';

import { ORIGIN_AMSL } from './fixtures';
import { createStore } from './store';

/** Where the tag of a drone is that stands on the hall floor. */
const ON_FLOOR = ORIGIN_AMSL - 1.5 + 0.04;

describe('the height a drone shows', () => {
  let store: ReturnType<typeof createStore>;

  /** Puts a drone that started on a pad at a height above the hall floor. */
  const fly = (id: string, pad: number, height: number, amsl = true) => {
    const uav = {
      id,
      errors: [],
      position: {
        lat: 0,
        lon: 0,
        ahl: height - pad,
        amsl: amsl ? ON_FLOOR + height : undefined,
      },
    } as unknown as StoredUAV;
    store.dispatch(updateUAVs({ [id]: uav }));
  };
  const tile = (id: string) =>
    createSingleUAVStatusSummarySelector()(store.state(), id).details;
  const height = (id: string) => getDisplayedHeightByUavId(store.state(), id);

  beforeEach(() => {
    store = createStore();
    fly('1', 0, 2.2);
    fly('3', 0.5, 2.2);
  });

  test('is above its own pad without a show height', () => {
    expect([tile('1'), tile('3')]).toEqual(['2.20m', '1.70m']);
    store.run(confirmShowHeight());
    store.run(startShowHeightOver());
    expect([tile('1'), tile('3')]).toEqual(['2.20m', '1.70m']);
  });

  test('is above the hall floor once a show height is set', () => {
    store.run(confirmShowHeight());
    expect([tile('1'), tile('3')]).toEqual(['2.20m', '2.20m']);
    expect(height('3')).toBeCloseTo(2.2);
  });

  test('counts from the hall floor on a raised stage as well', () => {
    store.run(changeStageHeight(0.1));
    store.run(confirmShowHeight());
    expect(tile('3')).toBe('2.20m');
  });

  test('stays above the pad without an altitude or the server feature', () => {
    store.run(confirmShowHeight());
    fly('3', 0.5, 2.2, false);
    expect(tile('3')).toBe('1.70m');
    expect(height('unknown')).toBeUndefined();
    fly('3', 0.5, 2.2);
    store.dispatch(clearServerFeatures());
    expect(tile('3')).toBe('1.70m');
  });

  test('does not make a drone on its box look airborne', () => {
    store.run(confirmShowHeight());
    fly('3', 0.5, 0.5);
    expect(tile('3')).toBe('ready');
  });
});
