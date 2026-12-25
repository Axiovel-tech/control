import { describe, expect, it } from '@jest/globals';

import { CommonClockId } from '~/features/clocks/types';
import {
  getRunningShowClock,
  isPreviewLocked,
} from '~/features/three-d/content';
import session, { setThreeDContent } from '~/features/session/slice';
import { setShowAuthorization } from '~/features/show/slice';
import type { RootState } from '~/store/reducers';

const stateWith = (authorized: boolean, method = 'auto') =>
  ({
    clocks: {
      byId: { [CommonClockId.SHOW]: { id: CommonClockId.SHOW, running: true } },
      order: [CommonClockId.SHOW],
    },
    show: { start: { authorized, method } },
  }) as unknown as RootState;

describe('content of the view', () => {
  it('stays on the drones when a show in flight is aborted', () => {
    const start = (authorized: boolean) => setShowAuthorization(authorized);
    const previewing = session(undefined, setThreeDContent('show'));
    const flying = session(previewing, start(true));
    expect(session(flying, start(false)).threeDContent).toBe('drones');
    expect(session(previewing, start(false)).threeDContent).toBe('show');
  });
});

describe('running show', () => {
  it('is one that somebody authorized, whatever its clock says', () => {
    expect(getRunningShowClock(stateWith(false))).toBeUndefined();
    expect(isPreviewLocked(stateWith(false))).toBe(false);
    expect(getRunningShowClock(stateWith(true))).toBeDefined();
    expect(isPreviewLocked(stateWith(true))).toBe(true);
  });

  it('has no known time when it is started with the remote control', () => {
    expect(getRunningShowClock(stateWith(true, 'rc'))).toBeUndefined();
  });
});
