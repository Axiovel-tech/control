import { put, select, takeEvery } from 'redux-saga/effects';

import { setRtlsAnchors } from '~/features/rtls/slice';
import { getGdmShowInfo } from '~/features/show/selectors';
import { loadingPromiseFulfilled } from '~/features/show/slice';
import type { RootState } from '~/store/reducers';

import { getShowHeightState, getSurveyHeights } from './selectors';
import { showHeightBecameStale, type StaleReason } from './slice';

/** What the record was set on that is no longer so. */
export const findStaleReason = (state: RootState): StaleReason | undefined => {
  const { record, staleReason } = getShowHeightState(state);
  if (record === undefined || staleReason !== undefined) {
    return undefined;
  }
  // anchors that are not heard say nothing about their survey
  const { surveyId } = getSurveyHeights(state);
  return surveyId !== undefined && surveyId !== record.surveyId
    ? 'survey'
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

/** Saga that voids the record when the survey or the show changes. */
export default function* showHeightSaga() {
  yield takeEvery(
    [setRtlsAnchors.type, loadingPromiseFulfilled.type],
    invalidateRecordSaga
  );
}
