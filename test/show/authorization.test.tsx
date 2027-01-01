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
// parts of the upload panel that need a browser window
jest.mock('~/features/upload/StartUploadButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('~/features/upload/UploadStatusLights', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('~/features/upload/UploadStatusLegend', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('~/components/avatar/SecondaryStatusLight', () => ({
  __esModule: true,
  default: ({ status }: { status: string }) => `light: ${status}`,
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

import DroneAvatar from '~/components/uavs/DroneAvatar';
import { CommonClockId } from '~/features/clocks/types';
import { _setMapping } from '~/features/mission/slice';
import {
  cancelPromptDialog,
  submitPromptDialog,
} from '~/features/prompt/actions';
import PromptDialog from '~/features/prompt/PromptDialog';
import { toggleShowAuthorization } from '~/features/show/authorization';
import { StartMethod } from '~/features/show/enums';
import { openStartTimeDialog } from '~/features/show/slice';
import {
  confirmShowHeight,
  startShowHeightOver,
} from '~/features/show-height/actions';
import { _averagingFinished } from '~/features/show-height/slice';
import {
  _notifyUploadFinished,
  _notifyUploadOnUavFailed,
  _notifyUploadOnUavSucceeded,
  _notifyUploadStartedAt,
  setupNextUploadJob,
} from '~/features/upload/slice';
import UploadPanel from '~/features/upload/UploadPanel';
import {
  LocalClockId,
  updateStartSettings,
} from '~/views/show-control/start-time-settings';

import { readingsAbove } from '../show-height/fixtures';
import { createStore } from '../show-height/store';

type TestStore = ReturnType<typeof createStore>;

const startUpload = (
  { dispatch }: TestStore,
  targets: string[],
  type = 'showUpload'
) => {
  dispatch(setupNextUploadJob({ type, payload: undefined, targets }));
  dispatch(_notifyUploadStartedAt(1));
};

/** Uploads the show; the server refuses it on the `refused` drones. */
const upload = (
  store: TestStore,
  targets: string[],
  refused: string[] = []
) => {
  startUpload(store, targets);
  store.dispatch(
    _notifyUploadOnUavSucceeded(targets.filter((id) => !refused.includes(id)))
  );
  store.dispatch(_notifyUploadOnUavFailed(refused));
  store.dispatch(_notifyUploadFinished({ success: true, cancelled: false }));
};

/** A show whose height is set and which every drone holds. */
const readyStore = () => {
  const store = createStore();
  store.run(confirmShowHeight());
  upload(store, ['1', '2', '3']);
  return store;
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

  test('asks nothing when every drone holds the show', async () => {
    await store.run(toggleShowAuthorization());
    expect(authorized(store)).toBe(true);
    expect(store.state().mission.commandsAreBroadcast).toBe(true);
    expect(prompt(store).open).toBe(false);
  });

  test.each<[string, (store: TestStore) => void, string, string]>([
    ['failed', (s) => upload(s, ['1', '2'], ['2']), '2', 'oldShowAndHeight'],
    [
      'is missing',
      (s) => s.dispatch(_setMapping(['1', '2', '3', '7'])),
      '7',
      'oldShowAndHeight',
    ],
    ['is outdated', (s) => s.run(startShowHeightOver()), '1, 2, 3', 'oldShow'],
    ['still runs', (s) => startUpload(s, ['3']), '3', 'uploading'],
  ])('asks first when an upload %s', async (_name, change, drones, text) => {
    change(store);
    const done = store.run(toggleShowAuthorization());
    expect(authorized(store)).toBe(false);
    expect(prompt(store)).toMatchObject({
      message: [{ subject: drones, text: `show.authorizationCheck.${text}()` }],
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

  test('asks first about drones that will refuse to take off', () => {
    const { dispatch, run } = store;
    dispatch(_averagingFinished(readingsAbove(0.47, 0.07, 0.17)));
    run(confirmShowHeight());
    void run(toggleShowAuthorization());
    expect(prompt(store).message).toEqual([
      { subject: '1', text: 'show.authorizationCheck.tooHigh(1)' },
      { subject: '3', text: 'show.authorizationCheck.tooLow(1)' },
    ]);
  });

  test('does not say that a drone with an old show stays down', () => {
    const { dispatch, run } = store;
    dispatch(_averagingFinished(readingsAbove(0.47, 0.07, 0.17)));
    run(confirmShowHeight());
    upload(store, ['3'], ['3']);
    void run(toggleShowAuthorization());
    expect(prompt(store).message).toEqual([
      { subject: '3', text: 'show.authorizationCheck.oldShowAndHeight()' },
      { subject: '1', text: 'show.authorizationCheck.tooHigh(1)' },
    ]);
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
    upload(store, ['1'], ['1']);
    await store.run(toggleShowAuthorization());
    expect(authorized(store)).toBe(false);
    expect(prompt(store).open).toBe(false);
  });

  test('another running upload and spare drones do not matter', async () => {
    startUpload(store, ['1'], 'parameterUpload');
    upload(store, ['9'], ['9']);
    await store.run(toggleShowAuthorization());
    expect(prompt(store).open).toBe(false);
    expect(authorized(store)).toBe(true);
  });

  test('is asked for by the start time dialog as well', async () => {
    store.dispatch(openStartTimeDialog());
    upload(store, ['2'], ['2']);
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
    upload(store, ['2'], ['2']);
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
    upload(store, ['2'], ['2']);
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
    upload(store, ['2'], ['2']);
    void store.run(toggleShowAuthorization());
    const markup = render(store, <PromptDialog />);
    const button = (name: string) =>
      markup.match(/<button[^>]*>/g)?.find((tag) => tag.includes(name));
    expect(button('prompt-dialog.cancel')).toMatch(/autofocus/i);
    expect(button('prompt-dialog.cancel')).toContain('MuiButton-contained');
    expect(button('prompt-dialog.confirm')).not.toMatch(/autofocus/i);
    expect(button('prompt-dialog.confirm')).toMatch(/MuiButton-textWarning/);
    expect(markup).toMatch(/<strong[^>]*>2<\/strong>/);
    expect(markup).toContain('show.authorizationCheck.authorizeAnyway');
  });

  test('an upload that failed on a drone is no success', () => {
    const store = readyStore();
    const panel = <UploadPanel jobType='showUpload' />;
    expect(render(store, panel)).toContain('uploadFinishedSuccessfully');
    upload(store, ['1', '2'], ['2']);
    const markup = render(store, panel);
    expect(markup).toContain('uploadPanel.uploadFailedOn(2)');
    expect(markup).toContain('upload-dialog.result');
    expect(markup).not.toContain('uploadFinishedSuccessfully');
    upload(store, ['2']);
    expect(render(store, panel)).toContain('uploadFinishedSuccessfully');
  });

  test('a drone is marked until its upload succeeds', () => {
    const store = readyStore();
    const tile = (id: string) => render(store, <DroneAvatar id={id} />);
    upload(store, ['1', '2'], ['2']);
    expect(tile('1')).not.toContain('light: ');
    expect(tile('2')).toContain('light: warning');
    upload(store, ['2']);
    expect(tile('2')).not.toContain('light: ');
  });
});
