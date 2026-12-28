import { beforeEach, describe, expect, jest, test } from '@jest/globals';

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

import { setRtlsSurveySketch } from '~/features/rtls/survey';
import {
  refitRtlsSurvey,
  startRtlsSurvey,
} from '~/features/rtls/survey-actions';
import { fitSignature } from '~/features/rtls/survey-frame';
import {
  plannedInFrame,
  type PlannedPoint,
} from '~/features/rtls/survey-profile';
import { loadRtlsSurveyProfile } from '~/features/rtls/survey-profile-actions';
import { getRtlsSurveyProfilePage } from '~/features/rtls/survey-profile-selectors';
import { getRtlsSurveyPage } from '~/features/rtls/survey-selectors';
import {
  roundCm,
  withAnchorIncluded,
  withAnchorMoved,
} from '~/features/rtls/survey-sketch';
import messageHub from '~/message-hub';

import { reply } from './rtls-test-store';
import { BOX_A_PROFILE, boxAProfile } from './survey-profile-fixture';
import { push, READY, RUN } from './survey-recording';
import {
  CELL,
  createSurveyTestStore,
  FOUR_ANCHORS,
  play,
  reportAnchors,
  run,
  stateOf,
  type SurveyTestStore,
  type TestAnchor,
} from './survey-test-store';

// eslint-disable-next-line @typescript-eslint/unbound-method -- a jest mock, never called through `this`
const sendMessage = jest.mocked(messageHub.sendMessage);

beforeEach(() => {
  sendMessage.mockReset();
});

/** Anchors 101..108 in slots 0..7, storing nothing. */
const EIGHT: TestAnchor[] = [101, 102, 103, 104, 105, 106, 107, 108].map(
  (id, slot) => ({ id, slot })
);

const pageOf = (store: SurveyTestStore) =>
  getRtlsSurveyPage(stateOf(store), CELL);

const sent = (): Record<string, unknown> =>
  sendMessage.mock.calls.at(-1)?.[0] as Record<string, unknown>;

/** A cell of `anchors` with `profile` loaded into it. */
const loadedCell = (
  anchors: TestAnchor[] = EIGHT,
  profile = BOX_A_PROFILE
): SurveyTestStore => {
  const store = createSurveyTestStore();
  reportAnchors(store, anchors);
  run(store, loadRtlsSurveyProfile(CELL, profile));
  return store;
};

/** Box A in its own frame, to the centimetre as the sketch draws it. */
const BOX_A_PLANNED: Record<number, PlannedPoint> = Object.fromEntries(
  Object.entries(plannedInFrame(BOX_A_PROFILE, 0, 1)!).map(
    ([slot, { x, y, z }]) => [slot, { x: roundCm(x), y: roundCm(y), z }]
  )
);

describe('the profile fills the sketch', () => {
  test('every planned anchor online: Survey is on offer at once', () => {
    const page = pageOf(loadedCell());
    for (const anchor of EIGHT) {
      const { x, y } = BOX_A_PLANNED[anchor.slot];
      expect(page.sketch.positions[String(anchor.id)]).toEqual({
        north: x,
        east: y,
      });
    }
    expect(page.sketch).toMatchObject({
      origin: '101',
      xAxis: '102',
      yPositive: '103',
      groupOf: {
        '101': 0,
        '102': 0,
        '103': 0,
        '104': 0,
        '105': 1,
        '106': 1,
        '107': 1,
        '108': 1,
      },
      groups: [],
    });
    expect(page.controls.canStart).toBe(true);
    expect(page.hintKeys).toEqual([]);
    expect(page.startTarget).toMatchObject({
      anchors: [101, 102, 103, 104, 105, 106, 107, 108],
      frame: {
        origin: 101,
        xAxis: 102,
        heightGroups: [
          [101, 102, 103, 104],
          [105, 106, 107, 108],
        ],
        upper: [105, 106, 107, 108],
        yPositive: 103,
      },
      skipPairs: [],
    });
    // A1 is on +x: the placement is the plan in the frame
    expect(page.startTarget?.placement?.['102']).toEqual({ x: 16.03, y: 0 });
  });

  test('tiers past the second name the height groups past Upper', () => {
    const three = boxAProfile({
      tiers: ['low', 'top', 'roof'],
      anchors: BOX_A_PROFILE.anchors.map((anchor) =>
        anchor.slot === 7 ? { ...anchor, height: 9, tier: 'roof' } : anchor
      ),
    });
    const page = pageOf(loadedCell(EIGHT, three));
    expect(page.sketch.groups).toEqual(['roof']);
    expect(page.sketch.groupOf['108']).toBe(2);
  });

  test('what the operator edits by hand stays', () => {
    const store = loadedCell();
    const moved = withAnchorMoved(pageOf(store).sketch, '103', {
      north: 1,
      east: 9,
    });
    store.dispatch(
      setRtlsSurveySketch({
        cell: CELL,
        sketch: withAnchorIncluded(moved, '108', false),
      })
    );
    const page = pageOf(store);
    expect(page.sketch.positions['103']).toEqual({ north: 1, east: 9 });
    expect(page.sketch.positions['104']).toEqual({
      north: BOX_A_PLANNED[3].x,
      east: BOX_A_PLANNED[3].y,
    });
    expect(page.sketch.excluded).toEqual(['108']);
    expect(page.startTarget?.anchors).not.toContain(108);
  });

  test('after a drag the drawing, not the profile, says which side +y is on', () => {
    const store = loadedCell();
    store.dispatch(
      setRtlsSurveySketch({
        cell: CELL,
        sketch: withAnchorMoved(pageOf(store).sketch, '103', {
          north: 1,
          east: -9,
        }),
      })
    );
    const page = pageOf(store);
    expect(page.sketch.yPositive).toBeUndefined();
    expect(page.startTarget?.frame).not.toMatchObject({ yPositive: 103 });
  });

  test('an anchor that comes online later is filled as it does', () => {
    const store = loadedCell(EIGHT.slice(0, 7));
    expect(pageOf(store).sketch.positions).not.toHaveProperty('108');
    reportAnchors(store, EIGHT);
    const page = pageOf(store);
    expect(page.sketch.positions['108']).toEqual({
      north: BOX_A_PLANNED[7].x,
      east: BOX_A_PLANNED[7].y,
    });
    expect(page.sketch.groupOf['108']).toBe(1);
  });

  test('another cell is not filled', () => {
    const store = createSurveyTestStore();
    reportAnchors(store, EIGHT);
    run(store, loadRtlsSurveyProfile('stage', BOX_A_PROFILE));
    expect(pageOf(store).sketch.positions).toEqual({});
    expect(getRtlsSurveyProfilePage(stateOf(store), CELL)).toBeUndefined();
  });
});

describe('skipped pairs on the wire', () => {
  const SKIPPING = boxAProfile({
    skipPairs: [
      [5, 0],
      [1, 4],
      [0, 3],
    ],
  });

  test('Survey sends them by system ID, ascending and sorted', async () => {
    const store = loadedCell(EIGHT, SKIPPING);
    sendMessage.mockResolvedValueOnce(reply(RUN[0].body));
    await run(store, startRtlsSurvey(CELL));
    expect(sent()).toMatchObject({
      action: 'start',
      skipPairs: [
        [101, 104],
        [101, 106],
        [102, 105],
      ],
    });
  });

  test('only the pairs of the surveyed group go', () => {
    const store = loadedCell(EIGHT, SKIPPING);
    store.dispatch(
      setRtlsSurveySketch({
        cell: CELL,
        sketch: withAnchorIncluded(pageOf(store).sketch, '106', false),
      })
    );
    expect(pageOf(store).startTarget?.skipPairs).toEqual([
      [101, 104],
      [102, 105],
    ]);
  });

  /** The four-anchor cell surveyed, with the skipping profile loaded. */
  const surveyedWithProfile = (): SurveyTestStore => {
    const store = loadedCell(FOUR_ANCHORS, SKIPPING);
    play(store, RUN);
    return store;
  };

  test('Refit sends the pairs of the measured group', async () => {
    const store = surveyedWithProfile();
    expect(pageOf(store).refitTarget?.skipPairs).toEqual([[101, 104]]);
    sendMessage.mockResolvedValueOnce(reply(RUN[0].body));
    await run(store, refitRtlsSurvey(CELL));
    expect(sent()).toMatchObject({ action: 'fit', skipPairs: [[101, 104]] });
  });

  test('a fit echoed with other skipped pairs is to be refitted', () => {
    const store = surveyedWithProfile();
    const target = pageOf(store).refitTarget!;
    const echo = { frame: target.frame, placement: target.placement };
    play(store, [push({ ...READY, ...echo, skipPairs: [[104, 101]] })]);
    expect(pageOf(store).sketchChanged).toBe(false);
    // an older server echoes none: the fit skipped nothing
    play(store, [push({ ...READY, ...echo })]);
    expect(pageOf(store).sketchChanged).toBe(true);
  });

  test('without the profile, a refit keeps the pairs the held fit skipped', () => {
    const store = createSurveyTestStore();
    reportAnchors(store, FOUR_ANCHORS);
    const frame = {
      origin: 101,
      xAxis: 102,
      heightGroups: [[101, 102, 103, 104]],
      upper: [],
      yPositive: 103,
    };
    play(store, [push({ ...READY, frame, skipPairs: [[104, 101]] })]);
    const page = pageOf(store);
    expect(page.sketchRestored).toBe(true);
    expect(page.refitTarget?.skipPairs).toEqual([[101, 104]]);
    expect(page.sketchChanged).toBe(false);
    expect(page.controls.canCommit || page.controls.commitBlockedKey).not.toBe(
      'rtlsSurvey.commit.refitFirst'
    );
    // a new survey without a profile skips nothing
    expect(page.startTarget?.skipPairs).toEqual([]);
  });

  test('the fit signature changes with them, not with their order', () => {
    const basis = { frame: { preset: 'two-tiers' as const } };
    const order = [101, 102, 103, 104];
    expect(fitSignature({ ...basis, skipPairs: [] }, order)).toBe(
      fitSignature(basis, order)
    );
    expect(fitSignature({ ...basis, skipPairs: [[104, 101]] }, order)).not.toBe(
      fitSignature(basis, order)
    );
    expect(
      fitSignature(
        {
          ...basis,
          skipPairs: [
            [103, 102],
            [104, 101],
          ],
        },
        order
      )
    ).toBe(
      fitSignature(
        {
          ...basis,
          skipPairs: [
            [101, 104],
            [102, 103],
          ],
        },
        order
      )
    );
  });
});

describe('the profile part of the page', () => {
  /** The four-anchor cell surveyed, with Box A loaded. */
  const surveyedFourWithBox = (): SurveyTestStore => {
    const store = loadedCell(FOUR_ANCHORS);
    play(store, RUN);
    return store;
  };

  test('names the slots nobody is in and the anchors the profile does not list', () => {
    const store = loadedCell([...EIGHT.slice(0, 6), { id: 109, slot: 8 }]);
    const page = getRtlsSurveyProfilePage(stateOf(store), CELL)!;
    expect(page.missingSlots).toEqual([6, 7]);
    expect(page.unlisted).toEqual(['109']);
    expect(page.initiators).toEqual(['101', '102']);
    expect(page.comparison).toBeUndefined();
  });

  test('compares a held fit of the four planned anchors', () => {
    const page = getRtlsSurveyProfilePage(
      stateOf(surveyedFourWithBox()),
      CELL
    )!;
    expect(page.comparison?.anchors.map(({ id }) => id)).toEqual([
      '101',
      '102',
      '103',
      '104',
    ]);
  });

  test('plans in the frame the held fit was made in', () => {
    const store = surveyedFourWithBox();
    const frame = {
      origin: 102,
      xAxis: 101,
      heightGroups: [[101, 102, 103, 104]],
      upper: [],
    };
    play(store, [push({ ...READY, frame })]);
    const page = getRtlsSurveyProfilePage(stateOf(store), CELL)!;
    const inFitFrame = plannedInFrame(BOX_A_PROFILE, 1, 0)!;
    expect(page.planned['102']).toEqual(inFitFrame[1]);
    expect(page.planned['104']).toEqual(inFitFrame[3]);
    // the recorded fit has 104 at (4.0029, 3.0019)
    expect(page.comparison?.anchors[3].offset?.dx).toBeCloseTo(
      4.0029 - inFitFrame[3].x,
      9
    );
  });

  test('a fit framed on an anchor the profile does not plan gets no offsets', () => {
    const withoutA1 = boxAProfile({
      frame: { origin: 0, xAxis: 2 },
      anchors: BOX_A_PROFILE.anchors.filter(({ slot }) => slot !== 1),
    });
    const store = loadedCell(FOUR_ANCHORS, withoutA1);
    play(store, RUN);
    const frame = {
      origin: 101,
      xAxis: 102,
      heightGroups: [[101, 102, 103, 104]],
      upper: [],
    };
    play(store, [push({ ...READY, frame })]);
    const page = getRtlsSurveyProfilePage(stateOf(store), CELL)!;
    expect(page.planned).toEqual({});
    expect(page.comparison?.anchors.map(({ id }) => id)).toEqual([
      '101',
      '103',
      '104',
    ]);
    expect(
      page.comparison?.anchors.every(({ offset }) => offset === undefined)
    ).toBe(true);
  });

  test('plans in the frame of the sketch while there is no fit', () => {
    const page = getRtlsSurveyProfilePage(stateOf(loadedCell()), CELL)!;
    expect(page.planned['101']).toEqual({ x: 0, y: 0, z: 0 });
    expect(page.planned['105'].z).toBeCloseTo(-6.65);
  });
});
