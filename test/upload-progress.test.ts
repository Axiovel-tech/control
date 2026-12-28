import { describe, expect, test } from '@jest/globals';

import { getUploadProgress } from '~/features/upload/selectors';
import type { RootState } from '~/store/reducers';

describe('upload progress', () => {
  test('a job whose last drone failed fills the bar', () => {
    const state = {
      upload: {
        dialog: { selectedJob: { type: 'show' } },
        currentJob: { type: 'show', running: true },
        history: {},
        queues: {
          failedItems: ['02'],
          itemsFinished: ['01'],
          itemsInProgress: [],
          itemsQueued: [],
          itemsWaitingToStart: [],
        },
        progresses: {},
        settings: { restrictToGlobalSelection: false },
      },
      mission: { mapping: ['01', '02'] },
    } as unknown as RootState;
    expect(getUploadProgress(state)).toEqual([100, 100]);
  });
});
