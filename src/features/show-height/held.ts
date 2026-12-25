/**
 * @file What the show height that is set says, for the rest of the app: these
 * selectors need nothing of the readings and the plans behind it.
 */

import { supportsShowHeightReference } from '~/features/servers/selectors';
import { getGdmShowInfo, isShowIndoor } from '~/features/show/selectors';
import type { AppSelector } from '~/store/reducers';

import type { ShowHeightRecord, ShowHeightSliceState } from './slice';

export const getShowHeightState: AppSelector<ShowHeightSliceState> = (state) =>
  state.showHeight;

export const isIndoorGdmShow: AppSelector<boolean> = (state) =>
  isShowIndoor(state) && getGdmShowInfo(state) !== undefined;

/**
 * The show height is set for indoor `.gdm` shows only, and only with a server
 * that has the drones check it.
 */
export const isShowHeightUsed: AppSelector<boolean> = (state) =>
  isIndoorGdmShow(state) && supportsShowHeightReference(state) === true;

/**
 * - `set`: the record holds and is sent;
 * - `stale`: it was set, but no longer holds;
 * - `without`: the operator chose to upload without a height;
 * - `unset`: nothing was decided yet.
 */
export type ShowHeightDecision = 'set' | 'stale' | 'without' | 'unset';

export const getShowHeightDecision: AppSelector<ShowHeightDecision> = (
  state
) => {
  const { record, staleReason, withoutHeightFor } = getShowHeightState(state);
  const showHash = getGdmShowInfo(state)?.showHash;
  return record !== undefined
    ? staleReason === undefined && record.showHash === showHash
      ? 'set'
      : 'stale'
    : withoutHeightFor !== undefined && withoutHeightFor === showHash
      ? 'without'
      : 'unset';
};

/**
 * The record, while it holds: the fleet's height stays as it is then, and new
 * readings are only checked against it.
 */
export const getHeldShowHeight: AppSelector<ShowHeightRecord | undefined> = (
  state
) =>
  getShowHeightDecision(state) === 'set'
    ? getShowHeightState(state).record
    : undefined;

/**
 * The altitude of a drone that stands on the hall floor, by the show height
 * that is set: above it, drones from different pads show heights that compare.
 * When the drones themselves gave the show height, this is the show's 0.
 */
export const getFloorAmslOfShow: AppSelector<number | undefined> = (state) => {
  const record = isShowHeightUsed(state) ? getHeldShowHeight(state) : undefined;
  return record && record.amslReference - (record.stageHeight ?? 0);
};
