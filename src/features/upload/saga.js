import isNil from 'lodash-es/isNil';
import { buffers, channel } from 'redux-saga';
import {
  all,
  call,
  cancelled,
  delay,
  fork,
  join,
  put,
  race,
  select,
  take,
  takeLatest,
} from 'redux-saga/effects';

import { errorToString, handleError } from '~/error-handling';
import { getMaximumConcurrentUploadTaskCount } from '~/features/settings/selectors';
import { flashLightOnUAVsAndHideFailures } from '~/utils/messaging';
import { createActionListenerSaga, putWithRetry } from '~/utils/sagas';

import { recalculateEstimatedCompletionTime } from './actions';
import { isNonRetryableUploadError } from './errors';
import { getSpecificationForJobType } from './jobs';
import {
  getCurrentUploadJob,
  getNextDroneFromUploadQueue,
  getUploadDialogState,
  getUploadItemsBeingProcessed,
  hasLastUploadSucceededOnAllUAVs,
  isUploadInProgress,
  shouldFlashLightsOfFailedUploads,
  shouldRetryFailedUploadsAutomatically,
} from './selectors';
import {
  _enqueueFailedUploads,
  _notifyUploadFinished,
  _notifyUploadOnUavCancelled,
  _notifyUploadOnUavFailed,
  _notifyUploadOnUavQueued,
  _notifyUploadOnUavStarted,
  _notifyUploadOnUavSucceeded,
  _notifyUploadStartedAt,
  _setErrorMessageForUAV,
  _setProgressInfoForUAV,
  cancelUpload,
  closeUploadDialog,
  startUpload,
} from './slice';

/* ----- Progress handling -------------------------------------------------- */

const uploadProgressChannel = channel(buffers.fixed(1));

function* uploadProgressHandlerSaga() {
  while (true) {
    const { uavId, progress } = yield take(uploadProgressChannel);
    yield put(_setProgressInfoForUAV(uavId, progress.percentage / 100));
  }
}

const uploadProgressCallback = (uavId, { progress }) =>
  uploadProgressChannel.put({ uavId, progress });

/* ----- Worker management -------------------------------------------------- */

/**
 * Special symbol used to make a worker task quit.
 */
const STOP = Symbol('STOP');

/**
 * How many times a failed upload is retried automatically on the same drone
 * within a single upload job.
 */
const MAX_AUTOMATIC_RETRIES = 3;

/**
 * Saga that runs a single upload worker.
 */
// Exported for tests
export function* runUploadWorker(chan, failed) {
  let outcome;
  let storedError;

  while (true) {
    const job = yield take(chan);

    if (job === STOP) {
      break;
    }

    const { executor, payload, selector, target: uavId } = job;
    outcome = undefined;
    storedError = undefined;

    let data = undefined;

    try {
      yield put(_notifyUploadOnUavStarted(uavId));
      data = selector ? yield select(selector, uavId) : undefined;
    } catch (error) {
      outcome = 'permanent-failure';
      storedError = error;
    }

    if (outcome === undefined) {
      try {
        yield call(
          executor,
          { uavId, payload, data },
          { onProgress: uploadProgressCallback }
        );
        outcome = 'success';
      } catch (error) {
        // The server refused for a reason that retrying cannot fix (e.g. the
        // drone's firmware lacks the show slot): do not retry automatically
        outcome = isNonRetryableUploadError(error)
          ? 'permanent-failure'
          : 'failure';
        storedError = error;
      } finally {
        if (yield cancelled() && !outcome) {
          outcome = 'cancelled';
        }
      }
    }

    switch (outcome) {
      case 'success':
        yield put(_notifyUploadOnUavSucceeded(uavId));
        break;

      case 'permanent-failure':
      case 'failure':
        // Only add normal failures to the failed list. Other failures must
        // not be retried, because they could cause an infinite loop.
        if (outcome === 'failure') {
          failed.push(uavId);
        }
        yield put(_notifyUploadOnUavFailed(uavId));
        yield put(
          _setErrorMessageForUAV(
            uavId,
            errorToString(storedError?.message || storedError)
          )
        );
        break;

      case 'cancelled':
        yield put(_notifyUploadOnUavCancelled(uavId));
        break;

      default:
        console.warn('Unknown outcome: ' + outcome);
        break;
    }

    yield put(recalculateEstimatedCompletionTime());
  }
}

/**
 * Saga that manages the execution of an upload operation to multiple drones
 * with a set of worker sagas forked off from the main uploader saga.
 */
// Exported for tests
export function* forkingWorkerManagementSaga(spec, job) {
  const { executor, selector } = spec;
  if (!executor) {
    console.warn(
      `Job type ${job.type} has no executor in its job specification, skipping job`
    );
    return;
  }

  const chan = yield call(channel, buffers.fixed(1));
  const workerCount = yield select(getMaximumConcurrentUploadTaskCount);
  const failed = [];
  const retries = {};
  const workers = [];

  let finished = false;
  let success = false;

  // create a given number of worker tasks, depending on the max concurrency
  // that we allow for the uploads
  for (let i = 0; i < workerCount; i++) {
    const worker = yield fork(runUploadWorker, chan, failed);
    workers.push(worker);
  }

  // feed the workers with upload jobs
  while (!finished) {
    const uavId = yield select(getNextDroneFromUploadQueue);
    const hasMore = !isNil(uavId);

    // First we check whether there is any job in the upload queue that we
    // can start straight away
    if (hasMore) {
      yield put(_notifyUploadOnUavQueued(uavId));
      yield putWithRetry(chan, {
        executor,
        payload: job.payload,
        selector,
        target: uavId,
      });
    } else {
      const shouldFlashLights = yield select(shouldFlashLightsOfFailedUploads);
      if (shouldFlashLights && failed.length > 0) {
        flashLightOnUAVsAndHideFailures(failed);
      }

      // No job in the upload queue. If there are jobs that failed _in this
      // session_ and the user wants to retry failed jobs automatically, it
      // is time to put them back in the queue. Drones that are out of retries
      // stay in the list of failed ones.
      const shouldRetry = yield select(shouldRetryFailedUploadsAutomatically);
      const toEnqueue = shouldRetry
        ? failed.filter((id) => (retries[id] ?? 0) < MAX_AUTOMATIC_RETRIES)
        : [];
      if (toEnqueue.length > 0) {
        for (const id of toEnqueue) {
          failed.splice(failed.indexOf(id), 1);
          retries[id] = (retries[id] ?? 0) + 1;
        }

        // Do not call retryFailedUploads() here because that would retry
        // _all_ failed uploads, even the ones that failed in a previous
        // session
        yield put(_enqueueFailedUploads(toEnqueue));
      } else {
        // No failed jobs or we don't restart them automatically.
        // Let's check whether there are any jobs still in progress; we need
        // to wait for them to complete because the user may still check
        // the "Retry failed uploads" checkbox any time.
        const itemsBeingProcessed = yield select(getUploadItemsBeingProcessed);
        if (itemsBeingProcessed.length > 0) {
          // Wait a bit; there's no point in busy waiting.
          yield delay(500);
        } else {
          finished = true;
          success = failed.length === 0;
        }
      }
    }
  }

  // send the stop signal to the workers
  for (let i = 0; i < workerCount; i++) {
    yield putWithRetry(chan, STOP);
  }

  // wait for all workers to terminate
  yield join(workers);

  return success;
}

/**
 * Saga that starts an upload saga and waits for either the upload saga to
 * finish, or a cancellation action.
 */
function* uploaderSagaWithCancellation() {
  const job = yield select(getCurrentUploadJob);
  if (!job.type) {
    console.warn('No job type was specified for upload job, skipping');
    return;
  }

  const spec = getSpecificationForJobType(job.type);
  if (!spec) {
    // Unknown job type
    console.warn(`Unknown job type: ${job.type}, skipping`);
    return;
  }

  yield put(_notifyUploadStartedAt(Date.now()));

  // yield put(recalculateEstimatedCompletionTime());

  try {
    const { workerManager = forkingWorkerManagementSaga } = spec;
    const { cancelled, success } = yield race({
      success: call(workerManager, spec, job),
      cancelled: take(cancelUpload),
    });
    yield put(
      _notifyUploadFinished({
        cancelled: Boolean(cancelled),
        success: Boolean(success),
      })
    );
  } catch (error) {
    handleError(error, { operation: 'Upload operation' });
    yield put(_notifyUploadFinished({ cancelled: false, success: false }));
  }
}

const startUploadActionListenerSaga = createActionListenerSaga({
  [startUpload]: uploaderSagaWithCancellation,
});

/* ----- Upload dialog ------------------------------------------------------ */

/**
 * How long the upload dialog shows the result of a job that needs nothing
 * more from the user before it closes, in milliseconds.
 */
const RESULT_DISPLAY_TIME = 1000;

/**
 * Saga that closes the upload dialog after a job that succeeded on all of its
 * drones. Any other outcome keeps the dialog open: the user has drones to look
 * at or to retry.
 */
function* closeDialogAfterSuccessSaga() {
  const { type } = yield select(getCurrentUploadJob);
  if (!(yield select(hasLastUploadSucceededOnAllUAVs, type))) {
    return;
  }

  yield delay(RESULT_DISPLAY_TIME);

  // the user may have moved on to another job in the meantime
  const { selectedJob } = yield select(getUploadDialogState);
  if (selectedJob?.type === type && !(yield select(isUploadInProgress))) {
    yield put(closeUploadDialog());
  }
}

/**
 * Compound saga related to the management of upload procedures.
 */
export default function* uploadManagementSaga() {
  yield all([
    startUploadActionListenerSaga(),
    uploadProgressHandlerSaga(),
    takeLatest(_notifyUploadFinished.type, closeDialogAfterSuccessSaga),
  ]);
}
