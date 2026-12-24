import delay from 'delay';

import { getGdmShowInfo } from '~/features/show/selectors';
import { getUAVIdToStateMapping } from '~/features/uavs/selectors';
import { isUploadInProgress } from '~/features/upload/selectors';
import type { AppThunk } from '~/store/reducers';

import { AVERAGING_MS } from './constants';
import { canBeUploaded, type DroneHeight } from './evaluate';
import { addSamples, averageSamples, type HeightSamples } from './reading';
import {
  getHeldShowHeight,
  getPlannedPads,
  getShowHeightDraft,
  getShowHeightState,
  getSurveyHeights,
  getUncheckedPads,
} from './selectors';
import {
  _averagingFinished,
  _averagingStarted,
  _stageHeightChanged,
  openShowHeightDialog,
  showHeightBecameStale,
  showHeightDeclined,
  showHeightDronesChecked,
  showHeightSet,
} from './slice';

/** Shorter than the time between two batches of reports in the store. */
const SAMPLING_PERIOD_MS = 250;

/** Averages the heights of the mission's drones; does nothing while one runs. */
export const readPadHeights =
  (): AppThunk<Promise<void>> => async (dispatch, getState) => {
    if (getShowHeightState(getState()).averagingSince !== undefined) {
      return;
    }
    const samples: HeightSamples = {};
    const uavIds = () => getPlannedPads(getState()).map(({ uavId }) => uavId);
    const startedAt = Date.now();
    dispatch(_averagingStarted(startedAt));
    while (Date.now() - startedAt < AVERAGING_MS) {
      addSamples(samples, getUAVIdToStateMapping(getState()), uavIds());
      await delay(SAMPLING_PERIOD_MS);
    }
    dispatch(
      _averagingFinished(
        averageSamples(samples, getUAVIdToStateMapping(getState()), uavIds())
      )
    );
  };

/** Opens the dialog with fresh heights on the way. */
export const openShowHeightDialogAndRead = (): AppThunk => (dispatch) => {
  dispatch(openShowHeightDialog());
  void dispatch(readPadHeights());
};

/** Changes the stage height; a record set with another one no longer holds. */
export const changeStageHeight =
  (stageHeight: number): AppThunk =>
  (dispatch, getState) => {
    const { stageHeight: current, record } = getShowHeightState(getState());
    if (stageHeight === current || isUploadInProgress(getState())) {
      return;
    }
    dispatch(_stageHeightChanged(stageHeight));
    if (record?.stageHeight !== undefined) {
      dispatch(showHeightBecameStale('stage'));
    }
  };

const byDrone = (drones: DroneHeight[]): Record<string, DroneHeight> =>
  Object.fromEntries(drones.map((drone) => [drone.uavId, drone]));

/**
 * Freezes the show height for the whole fleet. While a record holds and only
 * some drones moved or were replaced, checks those against it instead: the
 * fleet's height stays.
 */
export const confirmShowHeight = (): AppThunk => (dispatch, getState) => {
  const state = getState();
  const draft = getShowHeightDraft(state);
  const showHash = getGdmShowInfo(state)?.showHash;
  if (
    draft === undefined ||
    !canBeUploaded(draft) ||
    showHash === undefined ||
    isUploadInProgress(state)
  ) {
    return;
  }

  if (getHeldShowHeight(state) !== undefined) {
    const unchecked = getUncheckedPads(state).map(({ uavId }) => uavId);
    const checked = draft.drones.filter(({ uavId }) =>
      unchecked.includes(uavId)
    );
    dispatch(showHeightDronesChecked(byDrone(checked)));
    return;
  }

  const { showZero, commonOffset, amslReference, floor, drones } = draft;
  dispatch(
    showHeightSet({
      showZero,
      commonOffset,
      amslReference,
      surveyId: getSurveyHeights(state).surveyId,
      showHash,
      ...(floor === undefined
        ? {}
        : { stageHeight: getShowHeightState(state).stageHeight }),
      setAt: Date.now(),
      drones: byDrone(drones),
    })
  );
};

/** Uploads the loaded show with each drone's own home as height 0. */
export const declineShowHeight = (): AppThunk => (dispatch, getState) => {
  const showHash = getGdmShowInfo(getState())?.showHash;
  if (showHash !== undefined && !isUploadInProgress(getState())) {
    dispatch(showHeightDeclined(showHash));
  }
};
