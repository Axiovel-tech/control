import { describe, expect, jest, test } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';

jest.mock('~/message-hub', () => ({ __esModule: true, default: {} }));
// ES modules, which the CommonJS transform of the tests cannot load
jest.mock('delay', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('ky', () => ({ __esModule: true, default: {} }));
jest.mock('~/workers', () => ({ __esModule: true, default: {} }));
// needs a browser window
jest.mock('~/views/uavs/MappingToggleButton', () => ({
  __esModule: true,
  default: () => null,
}));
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
// a dialog renders into a portal, which a static render leaves out: its
// content is rendered in place instead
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

import { _setMapping } from '~/features/mission/slice';
import { setRtlsAnchors } from '~/features/rtls/slice';
import { EnvironmentType } from '~/features/show/enums';
import {
  openOnboardPreflightChecksDialog,
  setEnvironmentType,
} from '~/features/show/slice';
import {
  changeStageHeight,
  confirmShowHeight,
  startShowHeightOver,
} from '~/features/show-height/actions';
import {
  _averagingFinished,
  openShowHeightDialog,
} from '~/features/show-height/slice';
import ShowHeightUploadNotice from '~/features/upload/ShowHeightUploadNotice';
import OnboardPreflightChecksDialog from '~/views/show-control/OnboardPreflightChecksDialog';
import ShowHeightDialog from '~/views/show-control/ShowHeightDialog';
import ShowHeightButton from '~/views/show-control/ShowHeightButton';

import { readingsAbove, surveyedAnchors } from './fixtures';
import { createStore, HASH, show } from './store';

type TestStore = ReturnType<typeof createStore>;

const render = ({ store }: TestStore, element: React.ReactNode): string =>
  renderToStaticMarkup(<Provider store={store}>{element}</Provider>);

const PLACES = {
  step: <ShowHeightButton />,
  'upload dialog': <ShowHeightUploadNotice />,
  'onboard checks dialog': <OnboardPreflightChecksDialog />,
};

/** One drone too high, one too low and one that was not checked. */
const storeWithProblems = () => {
  const store = createStore();
  const { dispatch, run } = store;
  dispatch(openOnboardPreflightChecksDialog());
  run(confirmShowHeight());
  dispatch(_averagingFinished(readingsAbove(0.47, 0.07, 0.17)));
  run(confirmShowHeight());
  dispatch(_setMapping(['1', '9', '3']));
  return store;
};

describe('the drones that will refuse to take off', () => {
  test.each(Object.entries(PLACES))('are named in the %s', (_name, place) => {
    const markup = render(storeWithProblems(), place);
    expect(markup).toContain('showHeight.problem.tooHigh(1)');
    expect(markup).toContain('showHeight.problem.tooLow(3)');
    expect(markup).toContain('showHeight.problem.unchecked(9)');
  });

  test.each(Object.entries(PLACES))(
    'are not named in the %s when all is well or the height is void',
    (_name, place) => {
      const store = createStore();
      store.dispatch(openOnboardPreflightChecksDialog());
      store.run(confirmShowHeight());
      expect(render(store, place)).not.toContain('showHeight.problem');

      const voided = storeWithProblems();
      voided.run(startShowHeightOver());
      expect(render(voided, place)).not.toContain('showHeight.problem');
    }
  );

  test('are a warning in the upload dialog, not a new decision', () => {
    const store = storeWithProblems();
    store.dispatch(_setMapping(['1', '2', '3']));
    const markup = render(store, PLACES['upload dialog']);
    expect(markup).toContain('data-decision="set"');
    expect(markup).toContain('MuiAlert-colorWarning');
  });
});

describe('a drone that can take off but may stand on a wrong box', () => {
  test.each(Object.entries(PLACES))('is named in the %s', (_name, place) => {
    const store = createStore();
    store.dispatch(openOnboardPreflightChecksDialog());
    store.dispatch(_averagingFinished(readingsAbove(0.27, 0.07, 0.57)));
    store.run(confirmShowHeight());
    const markup = render(store, place);
    expect(markup).toContain('showHeight.problem.toCheck(1)');
    expect(markup).not.toContain('showHeight.problem.tooHigh');
  });
});

describe('the show height dialog', () => {
  const dialogWith = (...tags: number[]) => {
    const store = createStore();
    store.dispatch(show(HASH, [0, 0, 0.5, 0.5]));
    store.dispatch(_setMapping(['1', '2', '3', '4']));
    store.dispatch(openShowHeightDialog());
    store.dispatch(_averagingFinished(readingsAbove(...tags)));
    return render(store, <ShowHeightDialog />);
  };

  test('fills in the stage that the drones measure, to be confirmed', () => {
    const store = createStore();
    store.run(changeStageHeight(undefined));
    store.dispatch(_averagingFinished(readingsAbove(0.44, 0.44, 0.94)));
    store.dispatch(openShowHeightDialog());
    const markup = render(store, <ShowHeightDialog />);
    expect(markup).toContain('value="0.40"');
    expect(markup).toContain('showHeight.stageFromDrones()');
    expect(markup).toContain('showHeight.stage.measured(40)');
    expect(markup).toContain('data-testid="show-height-dialog.acknowledge"');
    expect(markup).toContain('MuiAlert-colorWarning');
    expect(markup).not.toContain('MuiAlert-colorError');

    store.run(changeStageHeight(0.4));
    const entered = render(store, <ShowHeightDialog />);
    expect(entered).toContain('value="0.4"');
    expect(entered).not.toContain('showHeight.stageFromDrones');
    expect(entered).not.toContain('show-height-dialog.acknowledge');
  });

  test('puts the strong notices first and says what to do', () => {
    const markup = dialogWith(0.09, 0.09, 0.14, 0.14);
    const places = [
      'data-level="strong"',
      'show-height-dialog.outside',
      'showHeight.drone.outsideAction(2)',
      'data-level="info"',
    ].map((text) => markup.indexOf(text));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  test('tells drones to check from those that stay on the ground', () => {
    const markup = dialogWith(0.07, 0.27, 0.57, 0.17);
    expect(markup).toContain('showHeight.drone.outsideAction(1)');
    expect(markup).toContain('showHeight.drone.toCheckAction(1)');
    expect(markup).toMatch(/data-uav="2" data-outside="false"/);
    expect(markup).toMatch(/data-uav="2" data-state="check"/);
    expect(markup).toMatch(/data-uav="4" data-outside="true"/);
  });

  test('has no row of offsets while no whole group is inside', () => {
    const row = 'showHeight.sideView.offset';
    expect(dialogWith(0.09, 0.09, 0.59, 0.59)).toContain(row);
    expect(dialogWith(0.09, 0.45, 0.59, 0.95)).not.toContain(row);
  });
});

describe('a show marked outdoor', () => {
  test('gets one line in the show panel while anchors are online', () => {
    const store = createStore();
    expect(render(store, PLACES.step)).not.toContain('step.outdoor');

    store.dispatch(setEnvironmentType(EnvironmentType.OUTDOOR));
    const markup = render(store, PLACES.step);
    expect(markup).toContain('showHeight.step.outdoor');
    expect(markup).not.toContain('<button');

    store.dispatch(
      setRtlsAnchors(surveyedAnchors(7, () => ({ active: false })))
    );
    expect(render(store, PLACES.step)).toBe('');
  });
});
