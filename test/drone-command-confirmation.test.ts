import { beforeEach, describe, expect, jest, test } from '@jest/globals';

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
import { type PromptResponse } from '~/features/prompt/types';
import { isConsoleQuery } from '~/features/uav-control/confirm';
import messageHub from '~/message-hub';
import store from '~/store';
import type { AppThunk, RootState } from '~/store/reducers';
import { type Latitude, type Longitude } from '~/utils/geography';
import {
  createUAVOperationThunks,
  flashLightOnUAVs,
  landUAVs,
  moveUAVs,
  moveUAVsToOwnTargets,
  positionHoldUAVs,
  shutdownUAVs,
  turnMotorsOnForUAVs,
} from '~/utils/messaging';

// eslint-disable-next-line @typescript-eslint/unbound-method -- a jest mock, never called through `this`
const startAsyncOperation = jest.mocked(messageHub.startAsyncOperation);
const confirm = jest.mocked(showConfirmationDialog);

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

    const sent = landUAVs(['07', '12'], {});
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(startAsyncOperation).not.toHaveBeenCalled();

    answer(true);
    await sent;

    expect(startAsyncOperation).toHaveBeenCalledTimes(1);
    expect(startAsyncOperation.mock.calls[0]?.[0]).toEqual({
      type: 'UAV-LAND',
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

    await landUAVs(['07', '12'], {});

    const message = confirm.mock.calls[0]?.[0];
    expect(message).toContain('droneCommand.confirm.message');
    expect(message).toContain('general.commands.land');
    expect(message).toContain('droneCommand.targets.ids');
    expect(message).toContain('07, 12');
    expect(dialogOptions()).toMatchObject({
      title: expect.stringContaining('droneCommand.confirm.title'),
      submitButtonLabel: 'general.commands.land',
    });
  });

  test('hold and land open with the confirm button focused', async () => {
    answerAlways(false);

    await landUAVs(['07'], {});
    await positionHoldUAVs(['07'], {});

    expect(dialogOptions(0)?.autoFocusButton).toBe('submit');
    expect(dialogOptions(1)?.autoFocusButton).toBe('submit');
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

  test('a keyboard shortcut goes through the same confirmation, broadcast shown as such', async () => {
    answerAlways(false);
    const thunks = createUAVOperationThunks({
      getTargetedUAVIds: () => ['07', '12', '17'],
      getTransportOptions: () => ({ broadcast: true, channel: 1 }),
    });

    // the shortcut's thunk reads only the two selectors above
    thunks.land()(jest.fn(), () => ({}) as RootState, undefined);
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    const message = confirm.mock.calls[0]?.[0];
    expect(message).toContain('droneCommand.targets.broadcast');
    expect(message).not.toContain('droneCommand.targets.ids');
    expect(startAsyncOperation).not.toHaveBeenCalled();
  });

  test('a command addressed to no drone asks nothing and sends nothing', async () => {
    await landUAVs([], {});

    expect(confirm).not.toHaveBeenCalled();
    expect(startAsyncOperation).not.toHaveBeenCalled();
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
