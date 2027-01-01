import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';

// Thin mocks for the heavy import chains, as in survey-page.test.ts.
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

import { clearRtlsDevices } from '~/features/rtls/slice';
import { setRtlsSurveySketch } from '~/features/rtls/survey';
import {
  clearRtlsSurveyProfile,
  loadRtlsSurveyProfile,
  setMeasuredPlace,
} from '~/features/rtls/survey-profile-actions';
import {
  getLoadedSurveyProfile,
  getPlannedSurveyAnchors,
} from '~/features/rtls/survey-profile-selectors';
import {
  readSurveyProfiles,
  writeSurveyProfiles,
} from '~/features/rtls/survey-profile-storage';
import { EMPTY_SKETCH } from '~/features/rtls/survey-sketch';
import messageHub from '~/message-hub';

import { BOX_A_PROFILE, boxAProfile } from './survey-profile-fixture';
import { CELL, createSurveyTestStore, run, stateOf } from './survey-test-store';

const KEY = 'axio.rtlsSurvey.profiles';

/** A local storage held in a map, as a browser would keep it. */
const fakeStorage = () => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
  };
};

let storage: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  storage = fakeStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'localStorage');
});

describe('survey profile storage', () => {
  test('reads back what it wrote', () => {
    writeSurveyProfiles({
      profile: { profile: BOX_A_PROFILE, committedBefore: 12 },
      recentProfiles: [BOX_A_PROFILE],
    });
    expect(readSurveyProfiles()).toEqual({
      profile: { profile: BOX_A_PROFILE, committedBefore: 12 },
      recentProfiles: [BOX_A_PROFILE],
    });
  });

  test('drops entries that are no profile', () => {
    storage.items.set(
      KEY,
      JSON.stringify({
        profile: { profile: { ...BOX_A_PROFILE, version: 2 } },
        recentProfiles: [{ name: 'junk' }, BOX_A_PROFILE, 7],
      })
    );
    expect(readSurveyProfiles()).toEqual({ recentProfiles: [BOX_A_PROFILE] });
  });

  test('reads nothing from text that is no JSON', () => {
    storage.items.set(KEY, '{not json');
    expect(readSurveyProfiles()).toEqual({ recentProfiles: [] });
  });

  test('swallows a storage that throws', () => {
    const refusing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: refusing,
      configurable: true,
    });
    expect(readSurveyProfiles()).toEqual({ recentProfiles: [] });
    expect(() =>
      writeSurveyProfiles({ recentProfiles: [BOX_A_PROFILE] })
    ).not.toThrow();
  });

  test('works without any storage', () => {
    Reflect.deleteProperty(globalThis, 'localStorage');
    expect(readSurveyProfiles()).toEqual({ recentProfiles: [] });
    expect(() =>
      writeSurveyProfiles({ recentProfiles: [BOX_A_PROFILE] })
    ).not.toThrow();
  });
});

describe('the loaded profile', () => {
  test('nothing is loaded at first', () => {
    const state = stateOf(createSurveyTestStore());
    expect(getLoadedSurveyProfile(state)).toBeUndefined();
    expect(getPlannedSurveyAnchors(state)).toBeUndefined();
    expect(state.rtlsSurvey.recentProfiles).toEqual([]);
  });

  test('loading stores it and starts the sketch again', () => {
    const store = createSurveyTestStore();
    store.dispatch(
      setRtlsSurveySketch({
        cell: CELL,
        sketch: {
          ...EMPTY_SKETCH,
          positions: { '101': { north: 3, east: 3 } },
          origin: '102',
          excluded: ['104'],
        },
      })
    );
    run(store, loadRtlsSurveyProfile(BOX_A_PROFILE));

    const state = stateOf(store);
    expect(state.rtlsSurvey.profile).toEqual({
      profile: BOX_A_PROFILE,
    });
    expect(state.rtlsSurvey.sketches[CELL]).toEqual({
      ...EMPTY_SKETCH,
      excluded: ['104'],
    });
    expect(getLoadedSurveyProfile(state)).toBe(BOX_A_PROFILE);
    expect(getPlannedSurveyAnchors(state)?.map(({ slot }) => slot)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(readSurveyProfiles().profile?.profile).toEqual(BOX_A_PROFILE);
  });

  test('loading and clearing geometry stay local without a venue', () => {
    const store = createSurveyTestStore();
    const { rtls, show } = store.getState();
    const { venue: _venue, ...geometry } = BOX_A_PROFILE;
    run(store, loadRtlsSurveyProfile(geometry));
    expect(getLoadedSurveyProfile(stateOf(store))).toEqual(geometry);
    expect(store.getState().rtls).toBe(rtls);
    expect(store.getState().show).toBe(show);
    run(store, clearRtlsSurveyProfile());
    expect(store.getState().rtls).toBe(rtls);
    expect(store.getState().show).toBe(show);
    expect(jest.mocked(messageHub).sendMessage.mock.calls).toHaveLength(0);
  });

  test('what was measured on site stays with the same places', () => {
    const store = createSurveyTestStore();
    const measured = () => stateOf(store).rtlsSurvey.profile?.measured;
    run(store, loadRtlsSurveyProfile(BOX_A_PROFILE));
    run(store, setMeasuredPlace([0, 4], [1, 2]));
    expect(readSurveyProfiles().profile?.measured).toEqual({
      0: [1, 2],
      4: [1, 2],
    });

    run(store, loadRtlsSurveyProfile(boxAProfile({ name: 'renamed' })));
    expect(measured()).toEqual({ 0: [1, 2], 4: [1, 2] });
    run(store, setMeasuredPlace([0, 4]));
    expect(readSurveyProfiles().profile?.measured).toBeUndefined();

    run(store, setMeasuredPlace([0, 4], [1, 2]));
    run(store, loadRtlsSurveyProfile(boxAProfile({ venue: 'other' })));
    expect(measured()).toBeUndefined();
  });

  test('a new store starts from what was stored', () => {
    run(createSurveyTestStore(), loadRtlsSurveyProfile(BOX_A_PROFILE));
    const state = stateOf(createSurveyTestStore());
    expect(getLoadedSurveyProfile(state)).toEqual(BOX_A_PROFILE);
    expect(state.rtlsSurvey.recentProfiles).toEqual([BOX_A_PROFILE]);
  });

  test('the recent profiles are the last five, newest first, one per name', () => {
    const store = createSurveyTestStore();
    const named = (name: string) => boxAProfile({ name });
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'b']) {
      run(store, loadRtlsSurveyProfile(named(name)));
    }
    expect(
      store.getState().rtlsSurvey.recentProfiles.map(({ name }) => name)
    ).toEqual(['b', 'f', 'e', 'd', 'c']);
  });

  test('clearing starts the sketch of its cell again, as loading does', () => {
    const store = createSurveyTestStore();
    run(store, loadRtlsSurveyProfile(BOX_A_PROFILE));
    store.dispatch(
      setRtlsSurveySketch({
        cell: CELL,
        sketch: {
          ...EMPTY_SKETCH,
          positions: { '101': { north: 0, east: 0 } },
          origin: '101',
          excluded: ['104'],
        },
      })
    );
    run(store, clearRtlsSurveyProfile());
    expect(store.getState().rtlsSurvey.sketches[CELL]).toEqual({
      ...EMPTY_SKETCH,
      excluded: ['104'],
    });
  });

  test('clearing leaves the recent profiles and stores that', () => {
    const store = createSurveyTestStore();
    run(store, loadRtlsSurveyProfile(BOX_A_PROFILE));
    run(store, clearRtlsSurveyProfile());
    expect(getLoadedSurveyProfile(stateOf(store))).toBeUndefined();
    expect(readSurveyProfiles()).toEqual({ recentProfiles: [BOX_A_PROFILE] });
  });

  test('outlives a change of server', () => {
    const store = createSurveyTestStore();
    run(store, loadRtlsSurveyProfile(BOX_A_PROFILE));
    store.dispatch(clearRtlsDevices());
    expect(getLoadedSurveyProfile(stateOf(store))).toBe(BOX_A_PROFILE);
    expect(store.getState().rtlsSurvey.recentProfiles).toHaveLength(1);
  });
});
