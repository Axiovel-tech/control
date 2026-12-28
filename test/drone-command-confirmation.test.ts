import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type React from 'react';

// The global store, the message hub and the snackbar sit on heavy import
// chains; the prompt is answered by the test.
jest.mock('~/store', () => {
  const state = {
    // A setting older Controls stored to skip confirmations; it must not
    // skip anything any more
    settings: { uavs: { uavOperationConfirmationStyle: 'never' } },
  };
  const getState = () => state;
  const dispatch = (action: unknown): unknown =>
    typeof action === 'function'
      ? (action as (...mockArgs: unknown[]) => unknown)(dispatch, getState)
      : action;
  return { __esModule: true, default: { dispatch, getState } };
});
jest.mock('~/message-hub', () => ({
  __esModule: true,
  default: { startAsyncOperation: jest.fn() },
}));
jest.mock('~/features/snackbar/actions', () => ({
  __esModule: true,
  showNotification: jest.fn(),
}));
jest.mock('~/error-handling', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('~/utils/logging', () => ({
  __esModule: true,
  default: () => ({ error: jest.fn() }),
}));
// Translations echo the key and its interpolated values, so the dialog's
// text can be checked
jest.mock('~/i18n', () => ({
  __esModule: true,
  default: {
    t: (key: string, values?: Record<string, unknown>): string =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  },
}));
jest.mock('~/features/prompt/actions', () => ({
  __esModule: true,
  showConfirmationDialog: jest.fn(),
}));

import { showConfirmationDialog } from '~/features/prompt/actions';
import { showNotification } from '~/features/snackbar/actions';
import { type PromptResponse } from '~/features/prompt/types';
import { isConsoleQuery } from '~/features/uav-control/confirm';
import messageHub from '~/message-hub';
import store from '~/store';
import type { AppThunk, RootState } from '~/store/reducers';
import { type Latitude, type Longitude } from '~/utils/geography';
import {
  createUAVOperationThunks,
  describeCommandFailures,
  flashLightOnUAVs,
  landUAVs,
  moveUAVs,
  moveUAVsToOwnTargets,
  positionHoldUAVs,
  returnToHomeUAVs,
  shutdownUAVs,
  turnMotorsOnForUAVs,
} from '~/utils/messaging';

// eslint-disable-next-line @typescript-eslint/unbound-method -- a jest mock, never called through `this`
const startAsyncOperation = jest.mocked(messageHub.startAsyncOperation);
const confirm = jest.mocked(showConfirmationDialog);
const notify = jest.mocked(showNotification);

/** The operator's answer, given when the test calls `answer()`. */
const deferAnswer = () => {
  let answer: (confirmed: boolean) => void = () => undefined;
  confirm.mockImplementation(
    (): AppThunk<Promise<PromptResponse>> => () =>
      new Promise((resolve) => {
        answer = (confirmed) => {
          resolve(confirmed ? { confirmed } : undefined);
        };
      })
  );
  return (confirmed: boolean) => {
    answer(confirmed);
  };
};

const answerAlways = (confirmed: boolean) =>
  confirm.mockImplementation(
    (): AppThunk<Promise<PromptResponse>> => () =>
      Promise.resolve(confirmed ? { confirmed } : undefined)
  );

/** Lets every pending promise callback run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

const dialogOptions = (call = 0) => confirm.mock.calls[call]?.[1];

describe('drone command confirmation', () => {
  beforeEach(() => {
    startAsyncOperation.mockResolvedValue({});
  });

  test('a command is not sent before the operator confirms, and is after', async () => {
    const answer = deferAnswer();

    const sent = returnToHomeUAVs(['07', '12'], {});
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(startAsyncOperation).not.toHaveBeenCalled();

    answer(true);
    await sent;

    expect(startAsyncOperation).toHaveBeenCalledTimes(1);
    expect(startAsyncOperation.mock.calls[0]?.[0]).toEqual({
      type: 'UAV-RTH',
      ids: ['07', '12'],
    });
  });

  test('cancel (or Escape) sends nothing', async () => {
    const answer = deferAnswer();

    const sent = turnMotorsOnForUAVs(['07'], {});
    await settle();
    answer(false);
    await sent;

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(startAsyncOperation).not.toHaveBeenCalled();
  });

  test('the dialog names the command and the drones it reaches', async () => {
    answerAlways(false);

    await returnToHomeUAVs(['07', '12'], {});

    const message = confirm.mock.calls[0]?.[0];
    expect(message).toContain('droneCommand.confirm.message');
    expect(message).toContain('general.commands.returnToHome');
    expect(message).toContain('droneCommand.targets.ids');
    expect(message).toContain('07, 12');
    expect(dialogOptions()).toMatchObject({
      title: expect.stringContaining('droneCommand.confirm.title'),
      submitButtonLabel: 'general.commands.returnToHome',
      autoFocusButton: 'cancel',
    });
  });

  test('hold and land are sent at once, without a dialog', async () => {
    await landUAVs(['07'], {});
    await positionHoldUAVs(['07', '12'], {});

    expect(confirm).not.toHaveBeenCalled();
    expect(startAsyncOperation.mock.calls.map((call) => call[0])).toEqual([
      { type: 'UAV-LAND', ids: ['07'] },
      { type: 'UAV-HOVER', ids: ['07', '12'] },
    ]);
  });

  test('a fleet-wide land that was not confirmed in place is sent at once, by broadcast', async () => {
    const thunks = createUAVOperationThunks({
      getTargetedUAVIds: () => ['07', '12', '17'],
      getTransportOptions: () => ({ broadcast: true, channel: 1 }),
    });

    thunks.land()(jest.fn(), () => ({}) as RootState, undefined);
    await settle();

    expect(confirm).not.toHaveBeenCalled();
    expect(startAsyncOperation.mock.calls[0]?.[0]).toMatchObject({
      type: 'UAV-LAND',
      ids: ['07', '12', '17'],
      transport: { broadcast: true },
    });
  });

  test.each([
    ['returnToHome', 'UAV-RTH'],
    ['shutdown', 'UAV-HALT'],
  ] as const)(
    '%s confirmed in place (second click) is sent without a dialog',
    async (operation, type) => {
      const thunks = createUAVOperationThunks({
        getTargetedUAVIds: () => ['07', '12'],
        getTransportOptions: () => ({ broadcast: true, channel: 0 }),
      });

      thunks[operation]({ confirmedInPlace: true })(
        jest.fn(),
        () => ({}) as RootState,
        undefined
      );
      await settle();

      expect(confirm).not.toHaveBeenCalled();
      expect(startAsyncOperation.mock.calls[0]?.[0]).toMatchObject({ type });
    }
  );

  test('a click event passed to a bound thunk does not count as confirmed', async () => {
    answerAlways(false);
    const thunks = createUAVOperationThunks({
      getTargetedUAVIds: () => ['07'],
    });

    const clickEvent = {
      type: 'click',
      preventDefault: jest.fn(),
    } as unknown as React.MouseEvent;
    thunks.shutdown(clickEvent)(jest.fn(), () => ({}) as RootState, undefined);
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(startAsyncOperation).not.toHaveBeenCalled();
  });

  test('Stop motors always asks, Cancel focused, and the stored "never" setting does not skip it', async () => {
    expect(
      store.getState().settings.uavs as Record<string, unknown>
    ).toMatchObject({ uavOperationConfirmationStyle: 'never' });
    answerAlways(false);

    await shutdownUAVs(['07'], {});

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).toContain(
      'droneCommand.warning.stopMotors'
    );
    expect(dialogOptions()).toMatchObject({
      submitButtonLabel: 'general.commands.stopMotors',
      autoFocusButton: 'cancel',
    });
    expect(startAsyncOperation).not.toHaveBeenCalled();
  });

  test('Stop motors is sent after confirmation', async () => {
    answerAlways(true);

    await shutdownUAVs(['07'], {});

    expect(startAsyncOperation.mock.calls[0]?.[0]).toMatchObject({
      type: 'UAV-HALT',
      ids: ['07'],
    });
  });

  test('a bound command thunk goes through the same confirmation, broadcast shown as such', async () => {
    answerAlways(false);
    const thunks = createUAVOperationThunks({
      getTargetedUAVIds: () => ['07', '12', '17'],
      getTransportOptions: () => ({ broadcast: true, channel: 1 }),
    });

    // the thunk reads only the two selectors above
    thunks.returnToHome()(jest.fn(), () => ({}) as RootState, undefined);
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    const message = confirm.mock.calls[0]?.[0];
    expect(message).toContain('droneCommand.targets.broadcast');
    expect(message).not.toContain('droneCommand.targets.ids');
    expect(startAsyncOperation).not.toHaveBeenCalled();
  });

  test('a command addressed to no drone sends nothing and says so', async () => {
    await landUAVs([], {});

    expect(confirm).not.toHaveBeenCalled();
    expect(startAsyncOperation).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]?.[0]).toMatchObject({
      message: expect.stringContaining('droneCommand.noTargets.selection'),
    });
  });

  test('a broadcast with no drone listed says that Control knows none', async () => {
    await positionHoldUAVs([], { transport: { broadcast: true } });

    expect(startAsyncOperation).not.toHaveBeenCalled();
    expect(notify.mock.calls[0]?.[0]).toMatchObject({
      message: expect.stringContaining('droneCommand.noTargets.broadcast'),
    });
  });

  test('a broadcast that ignores the IDs is sent even with no drone listed', async () => {
    await landUAVs([], { transport: { broadcast: true, ignoreIds: true } });

    expect(startAsyncOperation).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });

  test('a light signal to nobody stays silent', async () => {
    await flashLightOnUAVs([], {});

    expect(startAsyncOperation).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  test('a failure names the drones and the reasons the server gave', async () => {
    startAsyncOperation.mockResolvedValue({
      '04': true,
      '07': new Error('Hold sent, but the drone is in LOITER, not BRAKE'),
      '12': new Error('Hold sent, but the drone is in LOITER, not BRAKE'),
      '17': new Error('No response from the drone'),
    });

    await positionHoldUAVs(['04', '07', '12', '17'], {});

    expect(notify).toHaveBeenCalledTimes(1);
    const notification = notify.mock.calls[0]?.[0] as { message: string };
    expect(notification).toMatchObject({ semantics: 'error' });
    expect(notification.message).toContain('droneCommand.result.failedFor');
    expect(notification.message).toContain('"failed":3');
    expect(notification.message).toContain('"total":4');
    expect(notification.message).toContain(
      '07, 12 (Hold sent, but the drone is in LOITER, not BRAKE); 17 (No response from the drone)'
    );
  });

  test('a long list of failed drones is cut short', () => {
    const responses = Object.fromEntries(
      Array.from({ length: 10 }, (_, index) => [
        String(index + 1).padStart(2, '0'),
        new Error('timeout'),
      ])
    );

    expect(describeCommandFailures(responses)).toBe(
      'droneCommand.result.andMore {"ids":"01, 02, 03, 04, 05, 06, 07, 08","count":2} (timeout)'
    );
  });

  test('a light signal is sent without asking', async () => {
    await flashLightOnUAVs(['07'], {});

    expect(confirm).not.toHaveBeenCalled();
    expect(startAsyncOperation).toHaveBeenCalledTimes(1);
  });

  test('fly here asks first', async () => {
    answerAlways(false);

    await moveUAVs(['07'], {
      target: { lat: 1 as Latitude, lon: 2 as Longitude },
    });

    expect(dialogOptions()).toMatchObject({
      submitButtonLabel: 'mapContextMenu.flyHere',
    });
    expect(startAsyncOperation).not.toHaveBeenCalled();
  });

  test('fly here with a target per drone asks once for all of them', async () => {
    answerAlways(true);

    await moveUAVsToOwnTargets([
      ['07', { lat: 1 as Latitude, lon: 2 as Longitude, ahl: 3 }],
      ['12', { lat: 1 as Latitude, lon: 2 as Longitude, ahl: 4 }],
    ]);

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(startAsyncOperation).toHaveBeenCalledTimes(2);
  });
});

describe('console commands', () => {
  test.each([
    ['version', []],
    ['mode', []],
    ['param', ['PSC_POSZ_P']],
  ])('%s %j is a query and needs no confirmation', (command, args) => {
    expect(isConsoleQuery(command, args)).toBe(true);
  });

  test.each([
    ['mode', ['loiter']],
    ['param', ['PSC_POSZ_P', '1']],
    ['param', ['PSC_POSZ_P=1']],
    ['show', ['remove']],
    ['test', ['motor']],
    ['calib', ['compass']],
  ])('%s %j changes the drone and is confirmed', (command, args) => {
    expect(isConsoleQuery(command, args)).toBe(false);
  });
});
