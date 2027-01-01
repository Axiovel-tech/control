import delay from 'delay';

import { getGdmShowInfo } from '~/features/show/selectors';
import { getUAVIdToStateMapping } from '~/features/uavs/selectors';
import { isUploadInProgress } from '~/features/upload/selectors';
import type { AppThunk } from '~/store/reducers';

import { AVERAGING_MS, MAX_READING_MS } from './constants';
import { canBeUploaded, type DroneHeight } from './evaluate';
import {
  addSamples,
  averageSamples,
  type HeightSamples,
  isEveryDroneCalm,
} from './reading';
import {
  getHeldShowHeight,
  getPlannedPads,
  getShowHeightDraft,
  getShowHeightState,
  getSurveyHeights,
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

/**
 * Reads the heights of the mission's drones until each was calm for a while,
 * or the time is up; does nothing while a reading runs.
 */
export const readPadHeights =
  (): AppThunk<Promise<void>> => async (dispatch, getState) => {
    if (getShowHeightState(getState()).averagingSince !== undefined) {
      return;
    }
    const samples: HeightSamples = {};
    const drones = () =>
      [
        samples,
        getUAVIdToStateMapping(getState()),
        getPlannedPads(getState()).map(({ uavId }) => uavId),
      ] as const;
    const startedAt = Date.now();
    const elapsed = () => Date.now() - startedAt;
    dispatch(_averagingStarted(startedAt));
    do {
      addSamples(...drones());
      await delay(SAMPLING_PERIOD_MS);
    } while (
      elapsed() < AVERAGING_MS ||
      (elapsed() < MAX_READING_MS && !isEveryDroneCalm(...drones()))
    );
    dispatch(_averagingFinished(averageSamples(...drones())));
  };

/** Opens the dialog with fresh heights on the way. */
export const openShowHeightDialogAndRead = (): AppThunk => (dispatch) => {
  dispatch(openShowHeightDialog());
  void dispatch(readPadHeights());
};

/**
 * Changes the stage height, or leaves it to the drones when there is none. A
 * record set with another one no longer holds.
 */
export const changeStageHeight =
  (stageHeight: number | undefined): AppThunk =>
  (dispatch, getState) => {
    const { stageHeight: current, record } = getShowHeightState(getState());
    if (stageHeight === current || isUploadInProgress(getState())) {
      return;
    }
    dispatch(_stageHeightChanged(stageHeight));
    if (
      stageHeight !== undefined &&
      record?.stageHeight !== undefined &&
      record.stageHeight !== stageHeight
    ) {
      dispatch(showHeightBecameStale('stage'));
    }
  };

const byDrone = (drones: DroneHeight[]): Record<string, DroneHeight> =>
  Object.fromEntries(drones.map((drone) => [drone.uavId, drone]));

/**
 * The drones to upload to again: those the record knew nothing about where
 * they stand now, and those that stood outside their margin and no longer do.
 */
const changedDrones = (
  before: Record<string, DroneHeight>,
  now: readonly DroneHeight[]
): string[] =>
  now
    .filter(({ uavId, slot, outside }) => {
      const drone = before[uavId];
      return drone?.slot !== slot || (drone.outside && !outside);
    })
    .map(({ uavId }) => uavId);

/**
 * Freezes the show height for the whole fleet. While a record holds, only
 * takes over what the drones read against it: the fleet's height stays.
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

  const held = getHeldShowHeight(state);
  if (held !== undefined) {
    dispatch(
      showHeightDronesChecked({
        drones: byDrone(draft.drones),
        changed: changedDrones(held.drones, draft.drones),
      })
    );
    return;
  }

  const { showZero, commonOffset, amslReference, stageHeight, drones } = draft;
  const { surveyId, originAmsl, floorsAmsl } = getSurveyHeights(state);
  dispatch(
    showHeightSet({
      showZero,
      commonOffset,
      amslReference,
      surveyId,
      originAmsl,
      floorsAmsl,
      showHash,
      ...(stageHeight === undefined ? {} : { stageHeight }),
      setAt: Date.now(),
      drones: byDrone(drones),
    })
  );
};

/** Voids the height that is set, so that the next one is for every drone. */
export const startShowHeightOver = (): AppThunk => (dispatch, getState) => {
  if (
    getHeldShowHeight(getState()) !== undefined &&
    !isUploadInProgress(getState())
  ) {
    dispatch(showHeightBecameStale('startedOver'));
  }
};

/** Uploads the loaded show with each drone's own home as height 0. */
export const declineShowHeight = (): AppThunk => (dispatch, getState) => {
  const showHash = getGdmShowInfo(getState())?.showHash;
  if (showHash !== undefined && !isUploadInProgress(getState())) {
    dispatch(showHeightDeclined(showHash));
  }
};
