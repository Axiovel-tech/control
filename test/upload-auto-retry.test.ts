import { describe, expect, jest, test } from '@jest/globals';

// The saga's helpers pull in the message hub and the application store
jest.mock('~/error-handling', () => ({
  errorToString: String,
  handleError: jest.fn(),
}));
jest.mock('~/utils/messaging', () => ({
  flashLightOnUAVsAndHideFailures: jest.fn(),
}));
jest.mock('~/features/upload/actions', () => ({
  recalculateEstimatedCompletionTime: () => ({ type: 'recalculate' }),
}));

import { type Action, runSaga } from 'redux-saga';

import { forkingWorkerManagementSaga } from '~/features/upload/saga';
import uploadReducer, {
  putUavsInWaitingQueue,
  setUploadAutoRetry,
} from '~/features/upload/slice';

/**
 * Runs an upload job on the given drones. `failures` tells how many uploads
 * fail on each drone before one succeeds.
 */
async function runJob(failures: Record<string, number>, autoRetry?: boolean) {
  const attempts: Record<string, number> = {};
  const executor = ({ uavId }: { uavId: string }) => {
    attempts[uavId] = (attempts[uavId] ?? 0) + 1;
    if (attempts[uavId] <= failures[uavId]) {
      throw new Error('Timeout');
    }
  };

  let upload = uploadReducer(
    undefined,
    putUavsInWaitingQueue(Object.keys(failures))
  );
  const dispatch = (action: Action) => {
    upload = uploadReducer(upload, action);
  };

  if (autoRetry !== undefined) {
    dispatch(setUploadAutoRetry(autoRetry));
  }

  const success = await runSaga(
    { dispatch, getState: () => ({ upload, settings: { uavs: {} } }) },
    forkingWorkerManagementSaga,
    { executor },
    { type: 'test' }
  ).toPromise();

  return { attempts, success, failed: upload.queues.failedItems };
}

describe('automatic retry of failed uploads', () => {
  test('is on by default and lets a later attempt succeed', async () => {
    expect(await runJob({ '01': 0, '02': 1, '03': 3 })).toEqual({
      attempts: { '01': 1, '02': 2, '03': 4 },
      success: true,
      failed: [],
    });
  });

  test('gives up on a drone after three retries', async () => {
    expect(await runJob({ '01': 100, '02': 2 })).toEqual({
      attempts: { '01': 4, '02': 3 },
      success: false,
      failed: ['01'],
    });
  });

  test('does nothing when the user has turned it off', async () => {
    expect(await runJob({ '01': 1, '02': 0 }, false)).toEqual({
      attempts: { '01': 1, '02': 1 },
      success: false,
      failed: ['01'],
    });
  });
});
