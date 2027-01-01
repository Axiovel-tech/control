import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { combineReducers, configureStore } from '@reduxjs/toolkit';

// `~/message-hub` and the selector modules pull in the entire application
// store; they are stubbed with thin mocks (same approach as in
// test/rtls/sleep-actions.test.ts).
jest.mock('~/message-hub', () => ({
  __esModule: true,
  default: {
    execute: { startShowRTH: jest.fn() },
    sendMessage: jest.fn(),
    startAsyncOperation: jest.fn(() => Promise.resolve({})),
  },
}));
jest.mock('~/store', () => ({ getState: () => ({}) }));
jest.mock('~/utils/logging', () => () => ({}));
jest.mock('~/features/prompt/actions', () => ({}));
jest.mock('~/features/snackbar/actions', () => ({}));
jest.mock('~/features/settings/selectors', () => ({
  shouldConfirmUAVOperation: () => false,
}));
jest.mock('~/features/show/selectors', () => ({
  getGdmShowInfo: (state: { show: { gdm?: unknown } }) => state.show.gdm,
}));
jest.mock('~/features/show/constants', () => ({ JOB_TYPE: 'showUpload' }));
jest.mock('~/error-handling', () => ({
  errorToString: (error: unknown): string =>
    error instanceof Error ? error.message : String(error),
}));
jest.mock('~/features/mission/selectors', () => ({
  areFlightCommandsBroadcast: jest.fn(() => false),
  getMissionMapping: (state: { mapping: string[] }) => state.mapping,
}));
jest.mock('~/features/uavs/selectors', () => ({
  getSelectedUAVIds: jest.fn(() => ['02']),
}));

import { areFlightCommandsBroadcast } from '~/features/mission/selectors';
import { requestReturnToHome, sendShowRTH } from '~/features/show-rth/actions';
import reducer, { closeShowRTHDialog } from '~/features/show-rth/slice';
import messageHub from '~/message-hub';
import type { AppDispatch, AppThunk } from '~/store/reducers';
import { createUAVOperationThunks } from '~/utils/messaging';

const startShowRTH = jest.mocked(messageHub.execute.startShowRTH);
const plans = [true, true, false, true, true];
const createStore = (hasPlans?: boolean[]) =>
  configureStore({
    reducer: {
      dialogs: combineReducers({ showRTH: reducer }),
      show: () => ({
        gdm: hasPlans && {
          drones: hasPlans.map((hasRTHPlan) => ({
            hasRTHPlan,
            certified: true,
          })),
        },
      }),
      mapping: () => ['01', '02', '03', '04', '05'],
      upload: () => ({
        history: {
          showUpload: [
            {
              perUavStatuses: {
                '01': 'success',
                '02': 'success',
                '03': 'success',
                '04': 'success',
                '05': 'success',
              },
            },
            { perUavStatuses: { '04': 'error', '05': 'outdated' } },
          ],
        },
      }),
    },
  });
type Store = ReturnType<typeof createStore>;

// The test store only carries the slices read by the RTH commands.
const dispatchThunk = <R>(store: Store, thunk: AppThunk<R>) =>
  (store.dispatch as AppDispatch)(thunk);

let store: Store;

beforeEach(() => {
  store = createStore(plans);
});

describe('requestReturnToHome', () => {
  test('opens the dialog when drones hold a plan', () => {
    const fallback = jest.fn();

    dispatchThunk(store, requestReturnToHome(fallback));

    const dialog = store.getState().dialogs.showRTH;
    expect(fallback).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    expect(dialog.planHolders).toEqual(['01', '02']);
    expect(dialog.initialSelection).toEqual({
      returnAll: false,
      selected: ['02'],
    });
  });

  test('starts with return all in broadcast mode', () => {
    jest.mocked(areFlightCommandsBroadcast).mockReturnValueOnce(true);

    dispatchThunk(store, requestReturnToHome(jest.fn()));

    expect(store.getState().dialogs.showRTH.initialSelection.returnAll).toBe(
      true
    );
  });

  test.each([
    ['.skyc', undefined],
    ['.gdm without plans', [false]],
  ] as const)(
    'runs regular RTH immediately for %s without a network query',
    (_, flags) => {
      store = createStore(flags && [...flags]);
      const actions = createUAVOperationThunks({
        getTargetedUAVIds: () => ['02'],
        getTransportOptions: () => ({ channel: 1, broadcast: false }),
      });
      dispatchThunk(
        store,
        requestReturnToHome(() => dispatchThunk(store, actions.returnToHome()))
      );
      const hub = jest.mocked(messageHub);
      expect(hub.startAsyncOperation.mock.calls).toEqual([
        [
          {
            type: 'UAV-RTH',
            ids: ['02'],
            transport: { channel: 1, broadcast: false },
          },
          undefined,
        ],
      ]);
      expect(hub.sendMessage.mock.calls).toHaveLength(0);
      expect(startShowRTH).not.toHaveBeenCalled();
      expect(store.getState().dialogs.showRTH.open).toBe(false);
    }
  );

  test('offers an explicit fallback when the plan upload failed', () => {
    store = createStore([false, false, false, true]);
    const fallback = jest.fn();
    dispatchThunk(store, requestReturnToHome(fallback));
    expect(fallback).not.toHaveBeenCalled();
    expect(store.getState().dialogs.showRTH).toMatchObject({
      open: true,
      planHolders: [],
    });
  });
});

describe('sendShowRTH', () => {
  beforeEach(() => {
    dispatchThunk(store, requestReturnToHome(jest.fn()));
  });

  test('records the outcome', async () => {
    const outcome = {
      branchTimeUs: 42_000_000,
      succeeded: ['01'],
      failures: { '02': 'show RTH signal not implemented yet' },
    };
    startShowRTH.mockResolvedValueOnce(outcome);

    await dispatchThunk(
      store,
      sendShowRTH({ returnAll: false, selected: ['01', '02'] })
    );

    expect(startShowRTH).toHaveBeenCalledWith({ ids: ['01', '02'] });
    expect(store.getState().dialogs.showRTH.status).toEqual({
      state: 'sent',
      ...outcome,
    });
  });

  test('records a refusal', async () => {
    startShowRTH.mockRejectedValueOnce(
      new Error('RTH refused: The show is not running')
    );

    await dispatchThunk(store, sendShowRTH({ returnAll: true, selected: [] }));

    expect(startShowRTH).toHaveBeenCalledWith({ ids: ['01', '02'] });
    expect(store.getState().dialogs.showRTH.status).toEqual({
      state: 'error',
      error: 'RTH refused: The show is not running',
    });
  });

  test('ignores a late result after the dialog is reopened', async () => {
    let finish!: (outcome: Awaited<ReturnType<typeof startShowRTH>>) => void;
    startShowRTH.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const pending = dispatchThunk(
      store,
      sendShowRTH({ returnAll: false, selected: ['01'] })
    );
    expect(store.getState().dialogs.showRTH.status.state).toBe('sending');

    store.dispatch(closeShowRTHDialog());
    dispatchThunk(store, requestReturnToHome(jest.fn()));
    finish({ branchTimeUs: 42_000_000, succeeded: ['01'], failures: {} });
    await pending;

    expect(store.getState().dialogs.showRTH).toMatchObject({
      open: true,
      status: { state: 'idle' },
    });
  });

  test('sends nothing without a selection', async () => {
    await dispatchThunk(store, sendShowRTH({ returnAll: false, selected: [] }));

    expect(startShowRTH).not.toHaveBeenCalled();
    expect(store.getState().dialogs.showRTH.status).toEqual({ state: 'idle' });
  });
});
