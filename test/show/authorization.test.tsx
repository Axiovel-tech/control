import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';

jest.mock('~/message-hub', () => ({ __esModule: true, default: {} }));
// ES modules, which the CommonJS transform of the tests cannot load
jest.mock('delay', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('ky', () => ({ __esModule: true, default: {} }));
jest.mock('@rjsf/mui', () => ({ Form: () => null }));
jest.mock('@rjsf/validator-ajv8', () => ({}));
jest.mock('~/i18n', () => ({
  ...jest.requireActual<object>('~/i18n'),
  __esModule: true,
  default: {
    t: (key: string, values: object = {}) =>
      `${key}(${Object.values(values).join('|')})`,
  },
}));
jest.mock('~/workers', () => ({ __esModule: true, default: {} }));
jest.mock(
  'config',
  () => ({
    __esModule: true,
    default: { optimizeForSingleUAV: {}, optimizeUIForTouch: {} },
  }),
  { virtual: true }
);
jest.mock('~/error-handling', () => ({
  errorToString: String,
  handleError: jest.fn(),
}));
jest.mock('~/features/snackbar/actions', () => ({
  showNotification: jest.fn(),
}));
// a dialog renders into a portal, which a static render leaves out
jest.mock('@mui/material/Dialog', () => ({
  __esModule: true,
  default: ({
    children,
    open,
  }: {
    children: React.ReactNode;
    open: boolean;
  }) => (open ? <div>{children}</div> : null),
}));
jest.mock('react-i18next', () => {
  const t = (key: string, values: Record<string, unknown> = {}) =>
    `${key}(${Object.values(values).join('|')})`;
  return {
    useTranslation: () => ({ t }),
    withTranslation: () => (Wrapped: React.ComponentType<{ t: typeof t }>) => {
      const Translated = (props: object) => <Wrapped {...props} t={t} />;
      return Translated;
    },
  };
});

import { CommonClockId } from '~/features/clocks/types';
import {
  cancelPromptDialog,
  submitPromptDialog,
} from '~/features/prompt/actions';
import PromptDialog from '~/features/prompt/PromptDialog';
import { toggleShowAuthorization } from '~/features/show/authorization';
import { StartMethod } from '~/features/show/enums';
import { openStartTimeDialog } from '~/features/show/slice';
import { confirmShowHeight } from '~/features/show-height/actions';
import { _averagingFinished } from '~/features/show-height/slice';
import {
  LocalClockId,
  updateStartSettings,
} from '~/views/show-control/start-time-settings';

import { readingsAbove } from '../show-height/fixtures';
import { createStore } from '../show-height/store';

type TestStore = ReturnType<typeof createStore>;

/** A show whose height is set, with every drone on its pad. */
const readyStore = () => {
  const store = createStore();
  store.run(confirmShowHeight());
  return store;
};

/** Drone 1 stands too high and drone 3 too low: both will refuse. */
const standWrong = ({ dispatch, run }: TestStore) => {
  dispatch(_averagingFinished(readingsAbove(0.47, 0.07, 0.17)));
  run(confirmShowHeight());
};

const authorized = ({ state }: TestStore) => state().show.start.authorized;
const prompt = ({ state }: TestStore) => state().dialogs.prompt;

const startIn = (
  store: TestStore,
  timeOnClock = '00:01:00',
  authorize = true
) =>
  store.run(
    updateStartSettings({
      authorizeWhenSettingStartTime: authorize,
      clock: CommonClockId.MTC,
      method: StartMethod.AUTO,
      timeOnClock,
      utcDate: new Date(),
      utcTime: new Date(),
    })
  );

describe('authorizing the start', () => {
  let store: TestStore;
  beforeEach(() => {
    store = readyStore();
  });

  test('asks nothing when every drone stands on its pad', async () => {
    await store.run(toggleShowAuthorization());
    expect(authorized(store)).toBe(true);
    expect(store.state().mission.commandsAreBroadcast).toBe(true);
    expect(prompt(store).open).toBe(false);
  });

  test('asks first about drones that will refuse to take off', async () => {
    standWrong(store);
    const done = store.run(toggleShowAuthorization());
    expect(authorized(store)).toBe(false);
    expect(prompt(store)).toMatchObject({
      message: [
        { subject: '1', text: 'show.authorizationCheck.tooHigh(1)' },
        { subject: '3', text: 'show.authorizationCheck.tooLow(1)' },
      ],
      open: true,
      preferCancel: true,
    });

    store.run(cancelPromptDialog());
    await done;
    expect(authorized(store)).toBe(false);

    const again = store.run(toggleShowAuthorization());
    store.run(submitPromptDialog({ confirmed: true }));
    await again;
    expect(authorized(store)).toBe(true);
  });

  test('asks nothing about a drone that is only to be checked', async () => {
    store.dispatch(_averagingFinished(readingsAbove(0.27, 0.07, 0.57)));
    store.run(confirmShowHeight());
    await store.run(toggleShowAuthorization());
    expect(authorized(store)).toBe(true);
    expect(prompt(store).open).toBe(false);
  });

  test.each([
    [0.369, 'tooHighUncertain'],
    [0.4, 'tooHigh'],
    [-0.369, 'tooLowUncertain'],
    [-0.4, 'tooLow'],
  ])('a drone off by %s m is told as %s', (error, text) => {
    const { dispatch, run } = store;
    const readings = readingsAbove(0.07 + error, 0.07, 0.57);
    dispatch(_averagingFinished(readings));
    run(confirmShowHeight());
    void run(toggleShowAuthorization());
    expect(prompt(store).message).toEqual([
      {
        subject: '1',
        text: `show.authorizationCheck.${text}(1)`,
      },
    ]);
  });

  test('is withdrawn without a question', async () => {
    await store.run(toggleShowAuthorization());
    standWrong(store);
    await store.run(toggleShowAuthorization());
    expect(authorized(store)).toBe(false);
    expect(prompt(store).open).toBe(false);
  });

  test('is asked for by the start time dialog as well', async () => {
    store.dispatch(openStartTimeDialog());
    standWrong(store);
    const refused = startIn(store);
    expect(prompt(store).open).toBe(true);
    store.run(cancelPromptDialog());
    await refused;
    expect(store.state().show.start).toMatchObject({ authorized: false });
    expect(store.state().show.start.timeOnClock).toBeUndefined();
    expect(store.state().show.startTimeDialog.open).toBe(true);

    const accepted = startIn(store);
    store.run(submitPromptDialog({ confirmed: true }));
    await accepted;
    expect(store.state().show.start).toMatchObject({
      authorized: true,
      method: StartMethod.AUTO,
      timeOnClock: 60,
    });
    expect(store.state().show.startTimeDialog.open).toBe(false);
  });

  test('is not asked for by a start time that authorizes nothing', async () => {
    standWrong(store);
    await startIn(store, '00:01:00', false);
    expect(store.state().show.start).toMatchObject({
      authorized: false,
      timeOnClock: 60,
    });
    await startIn(store, 'never');
    expect(store.state().show.start.timeOnClock).toBeUndefined();
    expect(prompt(store).open).toBe(false);
  });

  test('a time from now counts from the answer', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    standWrong(store);
    const done = store.run(
      updateStartSettings({
        authorizeWhenSettingStartTime: true,
        clock: LocalClockId.RELATIVE,
        method: StartMethod.AUTO,
        timeOnClock: '00:01:00',
        utcDate: new Date(),
        utcTime: new Date(),
      })
    );
    now.mockReturnValue(1_020_000);
    store.run(submitPromptDialog({ confirmed: true }));
    await done;
    now.mockRestore();
    expect(store.state().show.start.utcTime).toBe(1080);
  });
});

describe('what the operator sees', () => {
  const render = ({ store }: TestStore, element: React.ReactNode) =>
    renderToStaticMarkup(<Provider store={store}>{element}</Provider>);

  test('the question names the drones in bold and advises Cancel', () => {
    const store = readyStore();
    standWrong(store);
    void store.run(toggleShowAuthorization());
    const markup = render(store, <PromptDialog />);
    const button = (name: string) =>
      markup.match(/<button[^>]*>/g)?.find((tag) => tag.includes(name));
    expect(button('prompt-dialog.cancel')).toMatch(/autofocus/i);
    expect(button('prompt-dialog.cancel')).toContain('MuiButton-contained');
    expect(button('prompt-dialog.confirm')).not.toMatch(/autofocus/i);
    expect(button('prompt-dialog.confirm')).toMatch(/MuiButton-textWarning/);
    expect(markup).toMatch(/<strong[^>]*>1<\/strong>/);
    expect(markup).toContain('show.authorizationCheck.authorizeAnyway');
  });
});
