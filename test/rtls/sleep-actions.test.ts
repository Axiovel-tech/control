import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { configureStore } from '@reduxjs/toolkit';

// `~/message-hub` pulls in the entire application store and the snackbar
// actions render toasts; both sit on heavy import chains, so they are stubbed
// with thin mocks (same approach as in saga.test.ts).
jest.mock('~/message-hub', () => ({
  __esModule: true,
  default: { sendMessage: jest.fn() },
}));
jest.mock('~/features/snackbar/actions', () => ({
  __esModule: true,
  showError: jest.fn(),
  showNotification: jest.fn(),
}));
jest.mock('~/error-handling', () => ({
  errorToString: (error: unknown): string => String(error),
}));
jest.mock('~/features/prompt/actions', () => ({
  __esModule: true,
  showConfirmationDialog: jest.fn(),
}));

import { showConfirmationDialog } from '~/features/prompt/actions';
import { showError, showNotification } from '~/features/snackbar/actions';
import { setRtlsSleeping } from '~/features/rtls/sleep-actions';
import reducer, {
  rtlsSleepTransactionStarted,
  setRtlsDevicesFromStatus,
} from '~/features/rtls/slice';
import messageHub from '~/message-hub';

import { answer } from './rtls-test-store';

const sendMessage = (
  messageHub as unknown as {
    sendMessage: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  }
).sendMessage;

const createStore = () => configureStore({ reducer: { rtls: reducer } });
type Store = ReturnType<typeof createStore>;

// The store below is typed without the thunk-aware AppDispatch of the real
// application store; a structural cast keeps the tests honest at runtime.
const dispatchThunk = async (store: Store, thunk: unknown): Promise<void> =>
  (store.dispatch as unknown as (action: unknown) => Promise<void>)(thunk);

const confirm = jest.mocked(showConfirmationDialog);

// the operator says yes unless a test says otherwise
beforeEach(() => {
  confirm.mockReturnValue(answer(true));
});

const seedDevices = (store: Store, sleeping: boolean | undefined) => {
  store.dispatch(
    setRtlsDevicesFromStatus({
      '1': { online: true, role: 'tag', sleeping },
      '2': { online: true, role: 'tag', sleeping },
    })
  );
};

describe('setRtlsSleeping', () => {
  test('applies the authoritative result of an accepted wake to the store and skips the INF re-poll', async () => {
    const store = createStore();
    seedDevices(store, true);

    sendMessage.mockResolvedValueOnce({
      body: {
        type: 'X-RTLS-SLEEP',
        result: {
          '1': { accepted: true, sleeping: false },
          '2': { accepted: false, detail: 'no response' },
        },
      },
    });

    await dispatchThunk(store, setRtlsSleeping(['1', '2'], false));

    const { devices } = store.getState().rtls;
    // Accepted result is ground truth...
    expect(devices.byId['1'].sleeping).toBe(false);
    // ...while a refused device keeps its previous state.
    expect(devices.byId['2'].sleeping).toBe(true);

    // A wake must NOT re-poll X-RTLS-INF immediately: the device reboots
    // ~1.5 s after acking, so the instant poll would only read the stale
    // pre-reboot STANDBY latch and overwrite the truth applied above.
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect((sendMessage.mock.calls[0][0] as { type: string }).type).toBe(
      'X-RTLS-SLEEP'
    );
  });

  test('still refreshes the device list via X-RTLS-INF after a sleep', async () => {
    const store = createStore();
    seedDevices(store, false);

    sendMessage
      .mockResolvedValueOnce({
        body: {
          type: 'X-RTLS-SLEEP',
          result: {
            '1': { accepted: true, sleeping: true },
            '2': { accepted: true, sleeping: true },
          },
        },
      })
      .mockResolvedValueOnce({
        body: {
          type: 'X-RTLS-INF',
          status: {
            '1': { online: true, sleeping: true },
            '2': { online: true, sleeping: true },
          },
        },
      });

    await dispatchThunk(store, setRtlsSleeping(['1', '2'], true));

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect((sendMessage.mock.calls[1][0] as { type: string }).type).toBe(
      'X-RTLS-INF'
    );
    expect(store.getState().rtls.devices.byId['1'].sleeping).toBe(true);
  });

  test('marks the devices as pending while the transaction is in flight', async () => {
    const store = createStore();
    seedDevices(store, true);

    let resolveSend!: (value: unknown) => void;
    sendMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSend = resolve;
      })
    );

    const promise = dispatchThunk(store, setRtlsSleeping(['1'], false));
    // let the confirmation resolve
    await new Promise((resolve) => setImmediate(resolve));

    // Pending is set when the transaction starts...
    expect(store.getState().rtls.sleepPending).toEqual({ '1': true });

    resolveSend({
      body: {
        type: 'X-RTLS-SLEEP',
        result: { '1': { accepted: true, sleeping: false } },
      },
    });
    await promise;

    // ...and cleared when it settles.
    expect(store.getState().rtls.sleepPending).toEqual({});
  });

  test('clears the pending markers even when the transport fails', async () => {
    const store = createStore();
    seedDevices(store, true);

    sendMessage.mockRejectedValueOnce(new Error('boom'));

    await dispatchThunk(store, setRtlsSleeping(['1', '2'], false));

    expect(store.getState().rtls.sleepPending).toEqual({});
    expect(showError).toHaveBeenCalled();
    // The devices keep their previous state: no authoritative result arrived.
    expect(store.getState().rtls.devices.byId['1'].sleeping).toBe(true);
  });
});

describe('drone sleep and wake confirmation', () => {
  test.each([true, false])(
    'sleeping=%s asks first, naming the drones, and sends after yes',
    async (sleeping) => {
      const store = createStore();
      seedDevices(store, !sleeping);
      sendMessage.mockResolvedValue({
        body: { type: 'X-RTLS-SLEEP', result: {} },
      });

      await dispatchThunk(store, setRtlsSleeping(['1', '2'], sleeping));

      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm.mock.calls[0]?.[1]).toMatchObject({
        submitButtonLabel: sleeping
          ? 'general.commands.sleep'
          : 'general.commands.wake',
        autoFocusButton: 'cancel',
      });
      expect((sendMessage.mock.calls[0]?.[0] as { ids: unknown }).ids).toEqual(
        ['1', '2'].map(Number)
      );
    }
  );

  test('cancel sends nothing and leaves nothing pending', async () => {
    const store = createStore();
    seedDevices(store, false);
    confirm.mockReturnValue(answer(false));

    await dispatchThunk(store, setRtlsSleeping(['1', '2'], true));

    expect(sendMessage).not.toHaveBeenCalled();
    expect(store.getState().rtls.sleepPending).toEqual({});
  });
});

describe('bulk sleep/wake', () => {
  test('excludes devices with a transaction already in flight', async () => {
    const store = createStore();
    seedDevices(store, false);
    store.dispatch(rtlsSleepTransactionStarted(['1']));

    sendMessage
      .mockResolvedValueOnce({
        body: {
          type: 'X-RTLS-SLEEP',
          result: { '2': { accepted: true, sleeping: true } },
        },
      })
      .mockResolvedValueOnce({
        body: {
          type: 'X-RTLS-INF',
          status: {
            '1': { online: true, sleeping: false },
            '2': { online: true, sleeping: true },
          },
        },
      });

    await dispatchThunk(store, setRtlsSleeping('tags', true));

    // Device 1 is busy and must not be targeted by the bulk command.
    expect(sendMessage.mock.calls[0][0]).toEqual({
      type: 'X-RTLS-SLEEP',
      ids: [2],
      sleeping: true,
    });
  });

  test('sleep all leaves out devices whose role is not known yet', async () => {
    // such a device may be an anchor, which sleeps only through the anchor
    // actions and their armed-drone confirmation
    const store = createStore();
    store.dispatch(
      setRtlsDevicesFromStatus({
        '1': { online: true, role: 'tag', sleeping: false },
        '2': { online: true, sleeping: false },
        '3': { online: true, role: 'anchor-responder' },
      })
    );
    sendMessage
      .mockResolvedValueOnce({
        body: {
          type: 'X-RTLS-SLEEP',
          result: { '1': { accepted: true, sleeping: true } },
        },
      })
      .mockResolvedValueOnce({ body: { type: 'X-RTLS-INF', status: {} } });

    await dispatchThunk(store, setRtlsSleeping('tags', true));

    expect(sendMessage.mock.calls[0][0]).toEqual({
      type: 'X-RTLS-SLEEP',
      ids: [1],
      sleeping: true,
    });
  });

  test('is a no-op with a note when every device is busy', async () => {
    const store = createStore();
    seedDevices(store, true);
    store.dispatch(rtlsSleepTransactionStarted(['1', '2']));

    await dispatchThunk(store, setRtlsSleeping('tags', false));

    expect(sendMessage).not.toHaveBeenCalled();
    expect(showNotification).toHaveBeenCalledWith('rtlsDevice.bulk.busy');
  });
});
