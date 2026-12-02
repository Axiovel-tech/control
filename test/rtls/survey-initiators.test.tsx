import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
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
import {
  type RtlsSurveyInitiators,
  surveyOfBody,
} from '~/features/rtls/survey-messages';
import { getRtlsSurveyAnchors } from '~/features/rtls/survey-selectors';
import { standardCellSketch } from '~/features/rtls/survey-sketch';
import messageHub from '~/message-hub';
import RtlsSurveyPanel from '~/views/rtls/RtlsSurveyPanel';
import SurveyInitiators from '~/views/rtls/survey/SurveyInitiators';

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
  recommended: { a: 101, b: 103, weak: false, role: 'time-reference' },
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

/** The survey the page shows now, as a control rendered with it. */
const shownOf = (store: SurveyTestStore) => {
  const { survey } = stateOf(store).rtlsSurvey;
  if (survey === undefined) {
    throw new Error('no survey');
  }
  return survey;
};

const mapped = (initiators: Record<string, unknown>): RtlsSurveyInitiators => {
  const found = surveyOfBody({ survey: { ...READY, initiators } })?.initiators;
  if (found === undefined) {
    throw new Error('no initiators');
  }
  return found;
};

/** Whether the B select in ``markup`` is disabled. */
const selectDisabled = (markup: string): boolean => {
  const input = /<input[^>]*data-testid="rtls-survey-initiator-b"[^>]*>/.exec(
    markup
  )?.[0];
  if (input === undefined) {
    throw new Error('no B select');
  }
  return / disabled=""/.test(input);
};

type Props = Record<string, unknown> & { children?: ReactNode };

/** The first element of a rendered tree whose props pass ``test``. */
const findElement = (
  node: ReactNode,
  test: (props: Props) => boolean
): ReactElement<Props> | undefined => {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const found = findElement(child, test);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }
  if (!isValidElement<Props>(node)) {
    return undefined;
  }
  return test(node.props) ? node : findElement(node.props.children, test);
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
      recommended: {
        a: '101',
        b: '103',
        weak: false,
        role: 'time-reference',
      },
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
    // the closed select shows B, marked as the recommended one
    expect(markup).toContain(
      'rtlsSurvey.initiators.recommendedOption(anchor=rtlsAnchor.role.slot(slot=2))'
    );
    expect(markup).toContain('rtlsSurvey.initiators.reason');
    expect(markup).toContain('data-testid="rtls-survey-initiators-warnings"');
    expect(markup).toContain('hears B in 80 of 100 rounds');
    expect(markup).not.toContain('rtlsSurvey.initiators.unsupported');
    expect(selectDisabled(markup)).toBe(false);

    const overridden = render(
      withFit({ ...INITIATORS, b: 104, overridden: true })
    );
    expect(overridden).toContain('data-overridden="true"');
    expect(overridden).not.toContain('rtlsSurvey.initiators.recommendedOption');
  });

  test('firmware without B says so and offers no choice', () => {
    const markup = render(
      withFit({ ...INITIATORS, supported: false, b: null, warnings: [] })
    );
    expect(markup).toContain('rtlsSurvey.initiators.unsupported');
    expect(selectDisabled(markup)).toBe(true);
  });

  test('the select passes the chosen B on, and none as undefined', () => {
    const onChoose = jest.fn();
    const tree = SurveyInitiators({
      initiators: mapped(INITIATORS),
      anchors: ['101', '103', '104'],
      nameOf: (id) => id,
      disabled: false,
      onChoose,
    });
    const select = findElement(tree, (props) => props.select === true);
    const change = select?.props.onChange as (event: {
      target: { value: string };
    }) => void;
    change({ target: { value: '104' } });
    change({ target: { value: 'none' } });
    expect(onChoose.mock.calls).toEqual([['104'], [undefined]]);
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

    await run(store, chooseRtlsSurveyInitiator(CELL, shownOf(store), '104'));

    expect(sendMessage).toHaveBeenCalledWith(
      { type: 'X-RTLS-SURVEY', action: 'initiators', b: 104, revision: 7 },
      { timeout: 15 }
    );
    const held = stateOf(store).rtlsSurvey;
    expect(held.survey?.initiators?.b).toBe('104');
    expect(held.outcome).toMatchObject({ result: 'selected' });
  });

  test('a choice names the revision it was made on, not a newer one', async () => {
    const store = withFit();
    const shown = shownOf(store);
    // another client chose one initiator after the select was rendered
    play(store, [
      push({
        ...READY,
        revision: 8,
        initiators: { ...INITIATORS, b: null, overridden: true },
      }),
    ]);
    sendMessage.mockResolvedValueOnce(reply({ type: 'X-RTLS-SURVEY' }));

    await run(store, chooseRtlsSurveyInitiator(CELL, shown, '104'));

    expect(sendMessage).toHaveBeenCalledWith(
      { type: 'X-RTLS-SURVEY', action: 'initiators', b: 104, revision: 7 },
      { timeout: 15 }
    );
  });

  test('one initiator is sent as null, and nothing without firmware support', async () => {
    const store = withFit();
    sendMessage.mockResolvedValueOnce(reply({ type: 'X-RTLS-SURVEY' }));
    await run(
      store,
      chooseRtlsSurveyInitiator(CELL, shownOf(store), undefined)
    );
    expect(sendMessage).toHaveBeenCalledWith(
      { type: 'X-RTLS-SURVEY', action: 'initiators', b: null, revision: 7 },
      { timeout: 15 }
    );

    sendMessage.mockReset();
    const unsupported = withFit({ ...INITIATORS, supported: false });
    await run(
      unsupported,
      chooseRtlsSurveyInitiator(CELL, shownOf(unsupported), '104')
    );
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe('the cell settings', () => {
  test('name the second initiator and its MAC', () => {
    const base = { differ: [], unknown: [], reference: 101 };
    expect(
      mapCellSettings({ ...base, secondInitiator: 108 })?.secondInitiator
    ).toBe('108');
    expect(
      mapCellSettings({ ...base, secondInitiator: null })?.secondInitiator
    ).toBeUndefined();
    expect(
      mapCellSettings({ ...base, secondInitiatorMac: 0 })?.secondInitiatorMac
    ).toBe(0);
    expect(
      mapCellSettings({ ...base, secondInitiatorMac: null })?.secondInitiatorMac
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
    store.dispatch(
      setRtlsCellSettings({
        ...base,
        secondInitiator: '108',
        secondInitiatorMac: 8,
      })
    );
    expect(line()).toContain('rtlsCellSettings.initiators.pair(a=101,b=108)');

    store.dispatch(setRtlsCellSettings({ ...base, secondInitiatorMac: 0 }));
    expect(line()).toContain('rtlsCellSettings.initiators.single(a=101)');
  });

  test('show a B no known anchor has by its MAC, and nothing unreported', () => {
    const store = createRtlsTestStore();
    const line = (): string =>
      renderToStaticMarkup(
        <Provider store={store}>
          <CellInitiators />
        </Provider>
      );
    const base = { differ: [], unknown: [], reference: '101' };

    store.dispatch(setRtlsCellSettings({ ...base, secondInitiatorMac: 99 }));
    expect(line()).toContain(
      'rtlsCellSettings.initiators.pairUnknown(a=101,mac=99)'
    );

    // a server that does not report B, or has not read A0's yet
    store.dispatch(setRtlsCellSettings(base));
    expect(line()).toContain('rtlsCellSettings.initiators.a(a=101)');
    expect(line()).not.toContain('single');
  });
});
