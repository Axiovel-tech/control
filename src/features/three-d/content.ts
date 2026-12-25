/**
 * @file What the 3D view shows: the drones, or a preview of the show.
 */

import { getClockById } from '~/features/clocks/selectors';
import { type Clock, CommonClockId } from '~/features/clocks/types';
import { StartMethod } from '~/features/show/enums';
import {
  getShowStartMethod,
  hasLoadedShowFile,
  isShowAuthorizedToStartLocally,
} from '~/features/show/selectors';
import { getUAVIdList } from '~/features/uavs/selectors';
import type { AppSelector } from '~/store/reducers';

export type ThreeDContent = 'drones' | 'show';

/**
 * Returns the clock of the show while the show runs. The clock itself runs from
 * the chosen start time on, whether or not the start was authorized. A show
 * started with the remote control has none, as the server does not know when it
 * began.
 */
export const getRunningShowClock: AppSelector<Clock | undefined> = (state) => {
  const clock = getClockById(state, CommonClockId.SHOW) as Clock | undefined;
  return clock?.running &&
    isShowAuthorizedToStartLocally(state) &&
    getShowStartMethod(state) !== StartMethod.RC
    ? clock
    : undefined;
};

/** Returns whether a preview could be mistaken for the show itself. */
export const isPreviewLocked: AppSelector<boolean> = (state) =>
  isShowAuthorizedToStartLocally(state);

/**
 * Returns what to show: what the user chose, else the show while there are no
 * drones to see.
 */
export const getThreeDContent: AppSelector<ThreeDContent> = (state) => {
  if (!hasLoadedShowFile(state) || isPreviewLocked(state)) {
    return 'drones';
  }

  return (
    state.session.threeDContent ??
    (getUAVIdList(state).length === 0 ? 'show' : 'drones')
  );
};
