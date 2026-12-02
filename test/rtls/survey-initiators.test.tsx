import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';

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
jest.mock('~/features/show/selectors', () => ({
  __esModule: true,
  isShowAuthorizedToStartLocally: (state: {
    show: { start: { authorized: boolean } };
  }): boolean => state.show.start.authorized,
}));
jest.mock('~/features/servers/selectors', () => ({
  __esModule: true,
  isConnected: (): boolean => false,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>): string =>
      values === undefined
        ? key
        : `${key}(${Object.entries(values)
            .map(([name, value]) => `${name}=${String(value)}`)
            .join(',')})`,
  }),
}));

import { mapCellSettings } from '~/features/rtls/cell-settings';
import CellInitiators from '~/features/rtls/CellInitiators';
import { setRtlsCellSettings } from '~/features/rtls/slice';
import { setRtlsSurveySketch } from '~/features/rtls/survey';
import { chooseRtlsSurveyInitiator } from '~/features/rtls/survey-actions';
import { surveyOfBody } from '~/features/rtls/survey-messages';
import { getRtlsSurveyAnchors } from '~/features/rtls/survey-selectors';
import { standardCellSketch } from '~/features/rtls/survey-sketch';
import messageHub from '~/message-hub';
import RtlsSurveyPanel from '~/views/rtls/RtlsSurveyPanel';

import { createRtlsTestStore, reply } from './rtls-test-store';
import { push, READY, RUN } from './survey-recording';
import {
  CELL,
  createSurveyTestStore,
  play,
  run,
  stateOf,
  type SurveyTestStore,
} from './survey-test-store';

// eslint-disable-next-line @typescript-eslint/unbound-method -- a jest mock, never called through `this`
const sendMessage = jest.mocked(messageHub.sendMessage);

/** What the server sends for the recorded fit: A0 is 101, B 103. */
const INITIATORS = {
  supported: true,
  a: 101,
  b: 103,
  overridden: false,
  recommended: { a: 101, b: 103, weak: false, role: 'power' },
  warnings: [
    {
      code: 'initiator-not-heard',
      device: 104,
      peer: 103,
      detail: 'hears B in 80 of 100 rounds',
    },
  ],
};

const withFit = (initiators: Record<string, unknown> = INITIATORS) => {
  const store = createSurveyTestStore();
  store.dispatch(
    setRtlsSurveySketch({
      cell: CELL,
      sketch: standardCellSketch(getRtlsSurveyAnchors(stateOf(store))),
    })
  );
  play(store, [...RUN, push({ ...READY, revision: 7, initiators })]);
  return store;
};

const render = (store: SurveyTestStore): string =>
  renderToStaticMarkup(
    <Provider store={store}>
      <RtlsSurveyPanel />
    </Provider>
  );

beforeEach(() => {
  sendMessage.mockReset();
});

describe('the initiators of a fit', () => {
  test('are read from the state object', () => {
    const survey = surveyOfBody({
      survey: { ...READY, initiators: INITIATORS },
    });
    expect(survey?.initiators).toEqual({
      supported: true,
      a: '101',
      b: '103',
      overridden: false,
      recommended: { a: '101', b: '103', weak: false, role: 'power' },
      warnings: [
        {
          code: 'initiator-not-heard',
          device: '104',
          peer: '103',
          detail: 'hears B in 80 of 100 rounds',
        },
      ],
    });
    expect(surveyOfBody({ survey: READY })?.initiators).toBeUndefined();
    expect(
      surveyOfBody({
        survey: { ...READY, initiators: { ...INITIATORS, b: null } },
      })?.initiators?.b
    ).toBeUndefined();
  });

  test('show A, B with the recommended one marked, the reason and the warnings', () => {
    const markup = render(withFit());
    expect(markup).toContain('data-testid="rtls-survey-initiators"');
    expect(markup).toContain(
      'rtlsSurvey.initiators.a(anchor=rtlsAnchor.role.slot(slot=0))'
    );
    expect(markup).toContain('rtlsSurvey.initiators.reason.power');
    expect(markup).toContain('data-testid="rtls-survey-initiators-warnings"');
    expect(markup).toContain('hears B in 80 of 100 rounds');
    expect(markup).not.toContain('rtlsSurvey.initiators.unsupported');
  });

  test('firmware without B says so and offers no choice', () => {
    const markup = render(
      withFit({ ...INITIATORS, supported: false, b: null, warnings: [] })
    );
    expect(markup).toContain('rtlsSurvey.initiators.unsupported');
  });

  test('choosing B sends it with the revision on screen', async () => {
    const store = withFit();
    sendMessage.mockResolvedValueOnce(
      reply({
        type: 'X-RTLS-SURVEY',
        action: 'initiators',
        result: 'selected',
        reason: null,
        survey: {
          ...READY,
          revision: 8,
          initiators: { ...INITIATORS, b: 104, overridden: true },
        },
      })
    );

    await run(store, chooseRtlsSurveyInitiator(CELL, '104'));

    expect(sendMessage).toHaveBeenCalledWith(
      { type: 'X-RTLS-SURVEY', action: 'initiators', b: 104, revision: 7 },
      { timeout: 15 }
    );
    const held = stateOf(store).rtlsSurvey;
    expect(held.survey?.initiators?.b).toBe('104');
    expect(held.outcome).toMatchObject({ result: 'selected' });
  });

  test('one initiator is sent as null, and nothing without firmware support', async () => {
    const store = withFit();
    sendMessage.mockResolvedValueOnce(reply({ type: 'X-RTLS-SURVEY' }));
    await run(store, chooseRtlsSurveyInitiator(CELL, undefined));
    expect(sendMessage).toHaveBeenCalledWith(
      { type: 'X-RTLS-SURVEY', action: 'initiators', b: null, revision: 7 },
      { timeout: 15 }
    );

    sendMessage.mockReset();
    const unsupported = withFit({ ...INITIATORS, supported: false });
    await run(unsupported, chooseRtlsSurveyInitiator(CELL, '104'));
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe('the cell settings', () => {
  test('name the second initiator', () => {
    const base = { differ: [], unknown: [], reference: 101 };
    expect(
      mapCellSettings({ ...base, secondInitiator: 108 })?.secondInitiator
    ).toBe('108');
    expect(
      mapCellSettings({ ...base, secondInitiator: null })?.secondInitiator
    ).toBeUndefined();
  });

  test('show the pair in the cell and lock views, or that A is alone', () => {
    const store = createRtlsTestStore();
    const line = (): string =>
      renderToStaticMarkup(
        <Provider store={store}>
          <CellInitiators />
        </Provider>
      );
    expect(line()).toBe('');

    const base = { differ: [], unknown: [], reference: '101' };
    store.dispatch(setRtlsCellSettings({ ...base, secondInitiator: '108' }));
    expect(line()).toContain('rtlsCellSettings.initiators.pair(a=101,b=108)');

    store.dispatch(setRtlsCellSettings(base));
    expect(line()).toContain('rtlsCellSettings.initiators.single(a=101)');
  });
});
