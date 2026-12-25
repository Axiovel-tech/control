import { put, select, takeEvery } from 'redux-saga/effects';

import { setRtlsAnchors } from '~/features/rtls/slice';
import { rtlsSurveyProfileLoaded } from '~/features/rtls/survey';
import { getGdmShowInfo } from '~/features/show/selectors';
import { loadingPromiseFulfilled } from '~/features/show/slice';
import type { RootState } from '~/store/reducers';

import { FLOOR_TOLERANCE_M } from './constants';
import type { SurveyHeights } from './floor';
import { getShowHeightState, getSurveyHeights } from './selectors';
import { median } from './statistics';
import {
  showHeightBecameStale,
  type ShowHeightRecord,
  type StaleReason,
} from './slice';

const hasMoved = (before: number | undefined, now: number | undefined) =>
  before !== undefined &&
  now !== undefined &&
  Math.abs(now - before) > FLOOR_TOLERANCE_M;

/** The floor by the anchors that give one in both `floors` and `others`. */
const commonFloor = (
  floors: Record<number, number> = {},
  others: Record<number, number> = {}
): number | undefined =>
  median(Object.keys(others).flatMap((slot) => floors[Number(slot)] ?? []));

/** Whether the anchors and the profile now say another height than then. */
const isFloorChanged = (
  record: ShowHeightRecord,
  { originAmsl, floorsAmsl }: SurveyHeights
): boolean =>
  hasMoved(record.originAmsl, originAmsl) ||
  hasMoved(
    commonFloor(record.floorsAmsl, floorsAmsl),
    commonFloor(floorsAmsl, record.floorsAmsl)
  ) ||
  // the drones gave the height only because nothing else did
  (record.floorsAmsl === undefined && floorsAmsl !== undefined);

/** What the record was set on that is no longer so. */
export const findStaleReason = (state: RootState): StaleReason | undefined => {
  const { record, staleReason } = getShowHeightState(state);
  if (record === undefined || staleReason !== undefined) {
    return undefined;
  }
  // anchors that are not heard say nothing about their survey
  const survey = getSurveyHeights(state);
  return survey.surveyId !== undefined && survey.surveyId !== record.surveyId
    ? 'survey'
    : isFloorChanged(record, survey)
      ? 'floor'
      : getGdmShowInfo(state)?.showHash === record.showHash
        ? undefined
        : 'show';
};

function* invalidateRecordSaga() {
  const reason: StaleReason | undefined = yield select(findStaleReason);
  if (reason !== undefined) {
    yield put(showHeightBecameStale(reason));
  }
}

/** Saga that voids the record when the survey, the floor or the show changes. */
export default function* showHeightSaga() {
  yield takeEvery(
    [
      setRtlsAnchors.type,
      rtlsSurveyProfileLoaded.type,
      loadingPromiseFulfilled.type,
    ],
    invalidateRecordSaga
  );
}
