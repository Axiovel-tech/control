import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';

// Thin mocks for the heavy import chains, as in survey-actions.test.ts.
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
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) =>
      `${key}(${Object.values(values).join('|')})`,
  }),
}));

import { rtlsInformationActions } from '~/features/rtls/handlers';
import {
  rtlsSurveyProfileCleared,
  rtlsSurveyProfileLoaded,
  setRtlsSurveyInitiatorChange,
} from '~/features/rtls/survey';
import { commitRtlsSurvey } from '~/features/rtls/survey-actions';
import { mapRtlsSurvey } from '~/features/rtls/survey-messages';
import {
  parseSurveyProfile,
  plannedInitiators,
  type RtlsSurveyProfile,
} from '~/features/rtls/survey-profile';
import { getRtlsSurveyPage } from '~/features/rtls/survey-selectors';
import messageHub from '~/message-hub';
import SurveyCommit from '~/views/rtls/survey/SurveyCommit';

import { reply } from './rtls-test-store';
import { BOX_A, BOX_A_PROFILE } from './survey-profile-fixture';
import { COMMIT, COMMIT_INCOMPLETE, READY, RUN } from './survey-recording';
import {
  acknowledge,
  CELL,
  createSurveyTestStore,
  information,
  play,
  run,
  stateOf,
  surveyOf,
} from './survey-test-store';

// eslint-disable-next-line @typescript-eslint/unbound-method -- a jest mock, never called through `this`
const sendMessage = jest.mocked(messageHub.sendMessage);

/** Box A with exactly these slots marked as initiators. */
const withInitiators = (slots: number[]) =>
  parseSurveyProfile({
    ...BOX_A,
    anchors: BOX_A.anchors.map((anchor) => ({
      ...anchor,
      initiator: slots.includes(anchor.slot),
    })),
  });

// non-null: these profiles are valid
const profileWith = (slots: number[]): RtlsSurveyProfile =>
  withInitiators(slots).profile!;

const ANCHORS = [0, 1, 2, 3].map((slot) => ({
  id: String(101 + slot),
  name: `A${slot}`,
  slot,
}));

describe('the planned initiators', () => {
  test('come in slot order, without the time reference', () => {
    expect(plannedInitiators(profileWith([3, 0, 1]), ANCHORS)).toEqual({
      ids: ['102', '104'],
      missingSlots: [],
      tooMany: false,
    });
  });

  test('a profile that names only the time reference clears the others', () => {
    expect(plannedInitiators(profileWith([0]), ANCHORS)).toEqual({
      ids: [],
      missingSlots: [],
      tooMany: false,
    });
  });

  test('a profile without initiators, or none, plans nothing', () => {
    expect(plannedInitiators(profileWith([]), ANCHORS)).toBeUndefined();
    expect(plannedInitiators(undefined, ANCHORS)).toBeUndefined();
  });

  test('name the slots that were not measured', () => {
    expect(plannedInitiators(profileWith([0, 1, 6]), ANCHORS)).toEqual({
      ids: ['102'],
      missingSlots: [6],
      tooMany: false,
    });
  });

  test('a profile with more than the anchors can hold still loads', () => {
    expect(withInitiators([0, 1, 2, 3, 4]).error).toBeUndefined();
    expect(plannedInitiators(profileWith([0, 1, 2, 3]), ANCHORS)?.tooMany).toBe(
      false
    );
    expect(
      plannedInitiators(profileWith([0, 1, 2, 3, 4]), ANCHORS)?.tooMany
    ).toBe(true);
  });
});

/** A store whose fit was made with `profile` loaded, ready to commit. */
const readyStore = (profile?: RtlsSurveyProfile) => {
  const store = createSurveyTestStore();
  if (profile !== undefined) {
    store.dispatch(rtlsSurveyProfileLoaded({ cell: CELL, profile }));
  }
  play(store, RUN);
  acknowledge(store);
  return store;
};

type Store = ReturnType<typeof readyStore>;

/** The same store, with the change of the initiators ticked. */
const changing = (store: Store): Store => {
  store.dispatch(setRtlsSurveyInitiatorChange(true));
  return store;
};

const pageOf = (store: Store) => getRtlsSurveyPage(stateOf(store), CELL);

describe('the commit with planned initiators', () => {
  beforeEach(() => {
    sendMessage.mockReset();
  });

  const commit = async (store: Store) => {
    sendMessage.mockResolvedValueOnce(reply(COMMIT_INCOMPLETE.body));
    await run(store, commitRtlsSurvey(CELL, surveyOf(store)));
    return sendMessage.mock.lastCall?.[0];
  };

  test('leaves the initiators alone unless the operator ticks it', async () => {
    const message = await commit(readyStore(BOX_A_PROFILE));
    expect(message).toMatchObject({ action: 'commit' });
    expect(message).not.toHaveProperty('initiators');
  });

  test('sends their system IDs once ticked', async () => {
    expect(await commit(changing(readyStore(BOX_A_PROFILE)))).toMatchObject({
      action: 'commit',
      initiators: [102],
    });
  });

  test('is ticked anew for another measurement or profile', () => {
    const measured = changing(readyStore(BOX_A_PROFILE));
    play(measured, RUN);
    expect(pageOf(measured).changeInitiators).toBe(false);

    const loaded = changing(readyStore(BOX_A_PROFILE));
    loaded.dispatch(
      rtlsSurveyProfileLoaded({ cell: CELL, profile: BOX_A_PROFILE })
    );
    expect(pageOf(loaded).changeInitiators).toBe(false);

    const cleared = changing(readyStore(BOX_A_PROFILE));
    cleared.dispatch(rtlsSurveyProfileCleared());
    cleared.dispatch(
      rtlsSurveyProfileLoaded({ cell: CELL, profile: BOX_A_PROFILE })
    );
    expect(pageOf(cleared).changeInitiators).toBe(false);
  });

  test('a retry repeats the commit and sends no list of its own', async () => {
    const store = changing(readyStore(BOX_A_PROFILE));
    const incomplete = COMMIT_INCOMPLETE.body as unknown as {
      type: string;
      survey: { commit: Record<string, unknown> };
    };
    sendMessage.mockResolvedValueOnce(
      reply({
        ...incomplete,
        survey: {
          ...incomplete.survey,
          commit: { ...incomplete.survey.commit, initiators: [102] },
        },
      })
    );
    await run(store, commitRtlsSurvey(CELL, surveyOf(store)));
    acknowledge(store);
    expect(pageOf(store).initiators).toBeUndefined();
    expect(await commit(store)).not.toHaveProperty('initiators');
  });

  test('sends an empty list for the time reference alone', async () => {
    expect(await commit(changing(readyStore(profileWith([0]))))).toMatchObject({
      initiators: [],
    });
  });

  test('sends no list without planned initiators', async () => {
    expect(await commit(changing(readyStore()))).not.toHaveProperty(
      'initiators'
    );
    expect(
      await commit(changing(readyStore(profileWith([]))))
    ).not.toHaveProperty('initiators');
  });

  test('leaves them alone when the profile plans too many', async () => {
    const store = changing(readyStore(profileWith([0, 1, 2, 3, 4])));
    expect(pageOf(store)).toMatchObject({
      changeInitiators: false,
      controls: { canCommit: true },
    });
    expect(await commit(store)).not.toHaveProperty('initiators');
  });

  test('is held back while a planned initiator was not measured', async () => {
    const store = readyStore(profileWith([0, 1, 6]));
    expect(pageOf(store).controls.canCommit).toBe(true);
    changing(store);
    expect(pageOf(store).controls).toMatchObject({
      canCommit: false,
      commitBlockedKey: 'rtlsSurvey.commit.initiatorMissing',
    });
    await run(store, commitRtlsSurvey(CELL, surveyOf(store)));
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe('what the crew sees', () => {
  const render = (store: Store): string => {
    const {
      changeInitiators,
      controls,
      currentInitiators,
      initiators,
      offline,
      survey,
      timeReference,
    } = pageOf(store);
    return renderToStaticMarkup(
      <SurveyCommit
        survey={survey!} // non-null: a survey was played
        controls={controls}
        offline={offline}
        timeReference={timeReference}
        initiators={initiators}
        currentInitiators={currentInitiators}
        changeInitiators={changeInitiators}
        locked={false}
        nameOf={(id) => `A${Number(id) - 101}`}
        onChangeInitiators={() => undefined}
        onCommit={() => undefined}
        onLock={() => undefined}
      />
    );
  };

  /** The store once the server committed, its answer changed by `change`. */
  const committed = (
    change: Record<string, unknown>,
    profile?: RtlsSurveyProfile
  ) => {
    const store = changing(readyStore(profile));
    const { body } = COMMIT[3];
    play(store, [
      {
        ...COMMIT[3],
        body: {
          ...body,
          survey: {
            ...READY,
            state: 'committed',
            commit: { surveyId: 12, results: {}, running: [], ...change },
          },
        },
      },
    ]);
    return store;
  };

  /** Has anchor 101 + slot store the MACs `stored(slot)`. */
  const storing = (store: Store, stored: (slot: number) => number[]): Store => {
    const body = information(0);
    for (const action of rtlsInformationActions({
      ...body,
      anchors: body.anchors.map((anchor, slot) => ({
        ...anchor,
        initiators: stored(slot),
      })),
    })) {
      store.dispatch(action);
    }
    return store;
  };

  test('before the commit: the initiators now and the new ones', () => {
    const ready = () => readyStore(BOX_A_PROFILE);
    expect(render(storing(ready(), () => [104, 102]))).toContain(
      'rtlsSurvey.commit.initiators.planned(A0, A3, A1|A0, A1)'
    );
    expect(render(storing(ready(), () => []))).toContain(
      'rtlsSurvey.commit.initiators.planned(A0|A0, A1)'
    );
    expect(
      render(storing(ready(), (slot) => (slot === 2 ? [104] : [102])))
    ).toContain('rtlsSurvey.commit.initiators.differ()|A0, A1');
    expect(render(ready())).toContain(
      'rtlsSurvey.commit.initiators.unknown()|A0, A1'
    );
    expect(render(readyStore())).not.toContain('initiators');
  });

  test('before the commit: the change is offered unticked', () => {
    const checkbox = /<input[^>]*type="checkbox"[^>]*>/;
    const store = readyStore(BOX_A_PROFILE);
    expect(checkbox.exec(render(store))?.[0]).not.toContain('checked');
    expect(checkbox.exec(render(changing(store)))?.[0]).toContain('checked');
  });

  test('before the commit: why too many cannot be written', () => {
    const markup = render(readyStore(profileWith([0, 1, 2, 3, 4])));
    expect(/<input[^>]*type="checkbox"[^>]*>/.exec(markup)?.[0]).toContain(
      'disabled'
    );
    expect(markup).toContain('rtlsSurvey.commit.initiators.tooMany(3|');
    expect(render(readyStore(profileWith([0, 1, 2, 3])))).not.toContain(
      'tooMany'
    );
  });

  test('before the commit: a planned initiator that was not measured', () => {
    const store = readyStore(profileWith([0, 6]));
    expect(render(store)).not.toContain('initiators.missing');
    expect(render(changing(store))).toContain(
      'rtlsSurvey.commit.initiators.missing(rtlsAnchor.role.slot(6))'
    );
  });

  test('after the commit: what was written, without a warning', () => {
    const markup = render(committed({ initiators: [102, 104] }, BOX_A_PROFILE));
    expect(markup).toContain(
      'rtlsSurvey.commit.initiators.written(A0, A1, A3)'
    );
    expect(markup).not.toContain('rtls-survey-initiators-');
  });

  test('after the commit: anchors that keep their old initiators', () => {
    const markup = render(
      committed({
        initiators: [102],
        leftOut: [
          { mac: 5, device: 105 },
          { mac: 6, device: null },
        ],
      })
    );
    expect(markup).toContain(
      'rtlsSurvey.commit.initiators.leftOut(A4, rtlsSurvey.commit.initiators.mac(6))'
    );
  });

  test('after the commit: a server that did not write the planned ones', () => {
    expect(render(committed({}, BOX_A_PROFILE))).toContain(
      'data-testid="rtls-survey-initiators-ignored"'
    );
    expect(render(committed({}))).not.toContain('rtls-survey-initiators');
  });
});

test('a malformed list of initiators reads as absent', () => {
  const commitOf = (initiators: unknown) =>
    mapRtlsSurvey({ ...READY, commit: { initiators } })?.commit;
  expect(commitOf(null)?.initiators).toBeUndefined();
  expect(commitOf([])?.initiators).toEqual([]);
  expect(commitOf([102, null, 'x'])?.initiators).toEqual(['102']);
});
