import { describe, expect, test } from '@jest/globals';

import { parseSurveyProfile } from '~/features/rtls/survey-profile';
import type { StoredUAV } from '~/features/uavs/types';
import {
  evaluateShowHeight,
  type HeldShowHeight,
  type HeightNotice,
  heightGroups,
  needsConfirmation,
} from '~/features/show-height/evaluate';
import { surveyHeights } from '~/features/show-height/floor';
import {
  lowestAfterClimb,
  plannedShowHeights,
} from '~/features/show-height/planned';
import {
  addSamples,
  averageSamples,
  type HeightSamples,
  isEveryDroneCalm,
} from '~/features/show-height/reading';
import { sideView } from '~/features/show-height/side-view';
import { median } from '~/features/show-height/statistics';
import UAVErrorCode from '~/flockwave/UAVErrorCode';
import UAV, { UAVAge } from '~/model/uav';

import {
  LOADED,
  ORIGIN_AMSL,
  plannedPads,
  readingsAbove,
  surveyedAnchors,
} from './fixtures';

const TAG = 0.04;

/** Evaluates drones whose tags are at these heights above the hall floor. */
const evaluate = (
  pads: number[],
  tags: number[],
  options: {
    stageHeight?: number;
    lowest?: number;
    survey?: ReturnType<typeof surveyHeights>;
  } = {}
) =>
  evaluateShowHeight({
    pads: plannedPads(...pads),
    readings: readingsAbove(...tags),
    survey: surveyHeights(surveyedAnchors(), LOADED),
    stageHeight: 0,
    ...options,
  })!;

const levelsOf = (notices: HeightNotice[]) =>
  Object.fromEntries(notices.map(({ kind, level }) => [kind, level]));

describe('median', () => {
  test('of odd, even and no values', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeUndefined();
  });
});

describe('planned heights', () => {
  test('skip the first climb and the last descent', () => {
    expect(lowestAfterClimb([0, 1, 1, 2, 0.6, 1.5, 1, 0])).toBe(0.6);
    expect(lowestAfterClimb([0, 0.5, 0.9, 0.9, 0.4, 0])).toBe(0.9);
    expect(lowestAfterClimb([0.5, 0.5])).toBe(0.5);
  });

  test('come from the trajectories, curves between keypoints included', () => {
    const planned = plannedShowHeights([
      {
        version: 1,
        points: [
          [0, [0, 0, 0.5], []],
          [2, [0, 0, 2], []],
          // dips to 1 m halfway
          [4, [0, 0, 2], [[0, 0, 0]]],
          [6, [0, 0, 0.5], []],
        ],
      },
      undefined,
    ]);
    expect(planned.pads).toEqual([0.5, undefined]);
    expect(planned.lowest).toBeCloseTo(1);
  });
});

describe('hall floor', () => {
  test('is the median over the anchors, with the origin altitude', () => {
    expect(surveyHeights(surveyedAnchors(), LOADED)).toMatchObject({
      surveyId: 7,
      originAmsl: ORIGIN_AMSL,
      planar: false,
      floor: -1.5,
      tiersDiffer: false,
    });
  });

  test('is known with a profile that marks many initiators', () => {
    const { profile } = parseSurveyProfile({
      ...LOADED.profile,
      anchors: LOADED.profile.anchors.map((anchor) => ({
        ...anchor,
        initiator: true,
      })),
    });
    expect(profile).toBeDefined();
    expect(
      surveyHeights(surveyedAnchors(), { ...LOADED, profile: profile! }).floor
    ).toBe(-1.5);
  });

  test('warns when the tiers disagree by more than 10 cm', () => {
    const raised = (by: number) =>
      surveyedAnchors(7, (slot) =>
        slot < 4
          ? {}
          : { ned: { down: -3.5 - by }, amsl: ORIGIN_AMSL + 3.5 + by }
      );
    expect(surveyHeights(raised(0.09), LOADED).tiersDiffer).toBe(false);
    expect(surveyHeights(raised(0.12), LOADED).tiersDiffer).toBe(true);
  });

  test('ignores anchors on another survey', () => {
    const anchors = surveyedAnchors(7, (slot) =>
      slot === 0 ? { surveyId: 3, ned: { down: 9 } } : {}
    );
    const survey = surveyHeights(anchors, LOADED);
    expect(survey.surveyId).toBe(7);
    expect(survey.floor).toBe(-1.5);
  });

  test('says why there is none', () => {
    const reason = (...args: Parameters<typeof surveyHeights>) =>
      surveyHeights(...args).noFloor;
    expect(reason([], LOADED)).toBe('noSurvey');
    expect(reason(surveyedAnchors(), undefined)).toBe('noProfile');
    expect(reason(surveyedAnchors(), { ...LOADED, cell: '1' })).toBe(
      'noProfile'
    );
    expect(
      reason(
        surveyedAnchors(7, () => ({ planar: true })),
        LOADED
      )
    ).toBe('planar');
    expect(
      reason(
        surveyedAnchors(7, () => ({ amsl: undefined })),
        LOADED
      )
    ).toBe('noOrigin');
    expect(
      reason(
        surveyedAnchors(7, (slot) => ({ index: slot + 20 })),
        LOADED
      )
    ).toBe('otherAnchors');
  });
});

describe('height groups', () => {
  test('join pads closer than 5 cm', () => {
    expect(
      heightGroups(plannedPads(0.5, 0, 0.02, 0.5)).map(({ uavIds }) => uavIds)
    ).toEqual([
      ['2', '3'],
      ['1', '4'],
    ]);
  });
});

describe('show height', () => {
  test('stands at floor + stage + tag', () => {
    const result = evaluate([0, 0], [1.04, 1.04], { stageHeight: 1 });
    expect(result.showZero).toBeCloseTo(-1.5 + 1 + TAG);
    expect(result.amslReference).toBeCloseTo(ORIGIN_AMSL - 0.46);
    expect(result.commonOffset).toBe(0);
    expect(levelsOf(result.notices)).toEqual({ commonOffset: 'info' });
  });

  test.each([
    ['a stage', [0.25, 0.25, 0.75], 0.25, 0, { stageMeasured: 'warning' }],
    // one box too many does not move the show
    ['one of three', [0.4, 0.6, 0.9], 0.4, 0, { stageMeasured: 'strong' }],
    [
      'readings a little high',
      [0.034, 0.034, 0.534],
      0.03,
      0.004,
      { stageMeasured: 'info' },
    ],
    // a stage is never below the floor
    [
      'readings too low',
      [-0.2, -0.2, 0.3],
      0,
      -0.2,
      { commonOffset: 'warning' },
    ],
  ])(
    'without an entry the drones give the stage: %s',
    (_name, raised, stageHeight, commonOffset, notices) => {
      const result = evaluate(
        [0, 0, 0.5],
        raised.map((height) => height + TAG),
        { stageHeight: undefined }
      );
      expect(result.stageHeight).toBe(stageHeight);
      expect(result.showZero).toBeCloseTo(-1.5 + stageHeight + TAG);
      expect(result.commonOffset).toBeCloseTo(commonOffset);
      expect(levelsOf(result.notices)).toEqual(notices);
    }
  );

  test('an entry counts, whatever the drones measure', () => {
    const result = evaluate([0, 0], [0.29, 0.29], { stageHeight: 0 });
    expect(result.stageHeight).toBe(0);
    expect(result.commonOffset).toBe(0.25);
    expect(levelsOf(result.notices)).toEqual({ commonOffset: 'warning' });
  });

  test('drones on planned boxes are on plan', () => {
    const { drones } = evaluate(
      [0, 0.5, 0, 0.5],
      [TAG, 0.5 + TAG, TAG, 0.5 + TAG]
    );
    expect(drones.map(({ error }) => error)).toEqual([0, 0, 0, 0]);
  });

  test('8 cm off is fine, 20 cm is to check, 40 cm is outside and first', () => {
    const { drones, commonOffset } = evaluate(
      [0, 0, 0, 0, 0, 0],
      [TAG, TAG, TAG, TAG + 0.08, TAG - 0.2, TAG + 0.4]
    );
    expect(commonOffset).toBe(0);
    expect(drones.slice(0, 3)).toMatchObject([
      { uavId: '6', error: 0.4, outside: true, toCheck: false },
      { uavId: '5', error: -0.2, outside: false, toCheck: true },
      { uavId: '4', error: 0.08, outside: false, toCheck: false },
    ]);
  });

  test.each([
    [0.15, false, false],
    [0.151, true, false],
    [0.35, true, false],
    [0.351, false, true],
  ])('%d m off: to check %s, outside %s', (off, toCheck, outside) => {
    for (const error of [off, -off]) {
      const [drone] = evaluate([0, 0, 0], [TAG, TAG, TAG + error]).drones;
      expect(drone).toMatchObject({ uavId: '3', error, toCheck, outside });
    }
  });

  test.each([
    [0.1, 'info'],
    [-0.1, 'info'],
    [0.2, 'warning'],
    [-0.2, 'warning'],
    [0.3, 'warning'],
    [0.31, 'strong'],
    [-0.31, 'strong'],
  ])('a stage %d m off is %s', (offset, level) => {
    const result = evaluate([0, 0], [TAG + offset, TAG + offset]);
    expect(result.commonOffset).toBeCloseTo(offset);
    expect(result.showZero).toBeCloseTo(-1.5 + TAG);
    expect(levelsOf(result.notices).commonOffset).toBe(level);
    expect(needsConfirmation(result.notices)).toBe(level === 'strong');
    expect(result.drones.some(({ outside }) => outside)).toBe(false);
  });

  test('a drone more than 0.5 m off its plan is outside whatever the rest', () => {
    const { drones } = evaluate([0, 0], [TAG + 0.55, TAG + 0.55]);
    expect(drones.every(({ outside }) => outside)).toBe(true);
  });

  test('warns strongly when the show comes too close to a raised stage', () => {
    const levels = (offset: number) =>
      levelsOf(evaluate([0], [TAG + offset], { lowest: 0.5 }).notices);
    expect(levels(0.2).lowClearance).toBeUndefined();
    expect(levels(0.25).lowClearance).toBe('strong');
  });

  const FLAT = [0, 0, 0, 0];
  const BOXES = [0, 0, 0.5, 0.5];

  test.each([
    // the planned pads, how far each drone is off, those to check, the halves
    ['2 + 2', FLAT, [0, 0, 0.3, 0.3], ['3', '4'], ['1', '2'], ['3', '4']],
    ['2 + 2 low', FLAT, [0, 0, -0.3, -0.3], ['3', '4'], ['3', '4'], ['1', '2']],
    ['on boxes', BOXES, [0, 0, 0.3, 0.3], ['3', '4'], ['1', '2'], ['3', '4']],
    [
      'low boxes',
      BOXES,
      [0, 0, -0.3, -0.3],
      ['3', '4'],
      ['3', '4'],
      ['1', '2'],
    ],
    ['mixed', BOXES, [0.3, 0, 0.3, 0], ['1', '3'], ['2', '4'], ['1', '3']],
    ['2 drones', [0, 0], [0.3, 0], ['1'], ['2'], ['1']],
    [
      '3 + 3',
      [0, 0, 0, 0, 0, 0],
      [0, 0.3, 0, 0.3, 0, 0.3],
      ['2', '4', '6'],
      ['1', '3', '5'],
      ['2', '4', '6'],
    ],
  ])(
    'the half on its pads counts, not the middle: %s',
    (_name, pads, off, toCheck, low, high) => {
      const result = evaluate(
        pads,
        pads.map((pad, index) => pad + TAG + off[index])
      );
      expect(result.commonOffset).toBe(0);
      expect(
        result.drones.filter((d) => d.toCheck).map(({ uavId }) => uavId)
      ).toEqual(toCheck);
      expect(result.notices).toEqual([
        { kind: 'twoHeights', level: 'strong', difference: 0.3, low, high },
        { kind: 'commonOffset', level: 'info', offset: 0 },
      ]);
      expect(needsConfirmation(result.notices)).toBe(true);
    }
  );

  test('noise does not decide which half counts', () => {
    const result = evaluate(FLAT, [0.11, 0.08, 0.43, 0.4]);
    expect(result.commonOffset).toBeCloseTo(0.055);
    expect(result.drones.map(({ toCheck }) => toCheck)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    const far = evaluate(FLAT, [TAG, TAG, TAG + 0.3, TAG + 1]);
    expect(far.commonOffset).toBe(0);
  });

  test('without a floor two halves keep the middle, with the notice', () => {
    const result = evaluate(FLAT, [0.1, 0.1, 0.5, 0.5], {
      survey: surveyHeights(surveyedAnchors(), undefined),
    });
    expect(result.showZero).toBeCloseTo(-1.5 + 0.3);
    expect(result.drones.every(({ toCheck }) => toCheck)).toBe(true);
    expect(levelsOf(result.notices)).toEqual({
      twoHeights: 'strong',
      noFloor: 'warning',
    });
  });

  test.each([
    [
      'one of three',
      [0, 0, 0],
      [TAG, TAG, TAG + 0.3],
      { commonOffset: 'info' },
    ],
    ['one of four', FLAT, [TAG, TAG, TAG, TAG + 0.3], { commonOffset: 'info' }],
    [
      'halves within the margin',
      BOXES,
      [TAG, TAG, 0.64 + TAG, 0.64 + TAG],
      { commonOffset: 'info', groupsDiffer: 'warning' },
    ],
  ])('no two heights: %s', (_name, pads, tags, levels) => {
    expect(levelsOf(evaluate(pads, tags).notices)).toEqual(levels);
  });

  test('two halves do not touch a height that is set', () => {
    const result = evaluateShowHeight({
      pads: plannedPads(...FLAT),
      readings: readingsAbove(TAG, TAG, TAG + 0.3, TAG + 0.3),
      survey: surveyHeights(surveyedAnchors(), LOADED),
      stageHeight: 0,
      held: { amslReference: ORIGIN_AMSL - 1.46, commonOffset: 0 },
    })!;
    expect(levelsOf(result.notices)).toEqual({ commonOffset: 'info' });
  });

  test('without a floor the drones give it, and no offset is common', () => {
    const result = evaluate([0, 0.5, 0], [0.24, 0.74, 0.25], {
      survey: surveyHeights(surveyedAnchors(), undefined),
      stageHeight: 3,
    });
    expect(result.floor).toBeUndefined();
    expect(result.amslReference).toBeCloseTo(ORIGIN_AMSL - 1.5 + 0.24);
    expect(result.commonOffset).toBe(0);
    expect(levelsOf(result.notices)).toEqual({ noFloor: 'warning' });
  });

  test('a planar survey and no reading give none', () => {
    expect(
      evaluate([0], [TAG], {
        survey: surveyHeights(
          surveyedAnchors(7, () => ({ planar: true })),
          LOADED
        ),
      })
    ).toBeUndefined();
    expect(evaluate([0], [])).toBeUndefined();
  });

  test('a height that is set stays while drones are checked against it', () => {
    const result = evaluateShowHeight({
      pads: plannedPads(0, 0),
      readings: readingsAbove(TAG + 0.3, TAG + 0.3),
      survey: surveyHeights(surveyedAnchors(), LOADED),
      stageHeight: 0,
      held: { amslReference: ORIGIN_AMSL - 1.46, commonOffset: 0.1 },
    })!;
    expect(result.showZero).toBe(-1.46);
    expect(result.drones.map(({ error }) => error)).toEqual([0.2, 0.2]);
  });

  test('fewer than half of the drones read is a strong warning', () => {
    const of = (total: number, held?: HeldShowHeight) =>
      levelsOf(
        evaluateShowHeight({
          pads: plannedPads(...Array.from({ length: total }, () => 0)),
          readings: readingsAbove(TAG),
          survey: surveyHeights(surveyedAnchors(), LOADED),
          stageHeight: 0,
          held,
        })!.notices
      );
    expect(of(3)).toMatchObject({ fewRead: 'strong' });
    expect(of(2)).not.toHaveProperty('fewRead');
    // the reading of one drone does not change a height that is set
    const held = { amslReference: ORIGIN_AMSL - 1.46, commonOffset: 0 };
    expect(of(3, held)).not.toHaveProperty('fewRead');
  });

  test('drones on one height that lie far apart get a warning', () => {
    const apart = (by: number, ...others: number[]) =>
      evaluate([0, 0, ...others.map(() => 0)], [TAG, TAG + by, ...others]);
    const result = apart(0.28, TAG + 0.14);
    expect(result.drones.some(({ toCheck }) => toCheck)).toBe(false);
    expect(result.notices).toContainEqual({
      kind: 'groupSpread',
      level: 'warning',
      pad: 0,
      difference: 0.28,
    });
    expect(levelsOf(apart(0.15).notices)).not.toHaveProperty('groupSpread');
    // the drone that is off is named already
    const toCheck = apart(0.29, TAG, TAG);
    expect(toCheck.drones[0]).toMatchObject({ uavId: '2', toCheck: true });
    expect(levelsOf(toCheck.notices)).not.toHaveProperty('groupSpread');
    const outside = apart(0.4, TAG, TAG);
    expect(outside.drones[0]).toMatchObject({ uavId: '2', outside: true });
    expect(levelsOf(outside.notices)).not.toHaveProperty('groupSpread');
  });

  test('one drone without a floor cannot be checked, and it says so', () => {
    const noFloor = surveyHeights(surveyedAnchors(), undefined);
    expect(
      levelsOf(evaluate([0], [TAG], { survey: noFloor }).notices)
    ).toMatchObject({ singleDrone: 'warning' });
    expect(
      levelsOf(evaluate([0, 0], [TAG, TAG], { survey: noFloor }).notices)
    ).not.toHaveProperty('singleDrone');
    expect(levelsOf(evaluate([0], [TAG]).notices)).not.toHaveProperty(
      'singleDrone'
    );
  });

  test('names the drones without a reading, assigned since or not', () => {
    const result = evaluateShowHeight({
      pads: plannedPads(0, 0, 0),
      readings: { ...readingsAbove(TAG), 2: { missing: 'asleep' } },
      survey: surveyHeights(surveyedAnchors(), LOADED),
      stageHeight: 0,
    })!;
    expect(result.unread).toEqual([
      { uavId: '2', slot: 1, pad: 0, missing: 'asleep' },
      { uavId: '3', slot: 2, pad: 0, missing: 'noHeight' },
    ]);
  });
});

describe('readings', () => {
  const drone = (changes: Partial<StoredUAV>): StoredUAV => ({
    ...new UAV('1').toJSON(),
    age: UAVAge.ACTIVE,
    lastUpdated: 1,
    ...changes,
  });
  const at = (
    amsl: number,
    positionUpdatedAt: number,
    lastUpdated = positionUpdatedAt
  ) =>
    drone({
      lastUpdated,
      positionUpdatedAt,
      position: { ...({ lat: 1, lon: 1 } as StoredUAV['position'])!, amsl },
    });

  const read = (reports: StoredUAV[]) => {
    const samples: HeightSamples = {};
    for (const uav of reports) {
      addSamples(samples, { 1: uav }, ['1']);
    }
    return averageSamples(samples, { 1: reports.at(-1) }, ['1'])['1'];
  };

  /** Reports every half second from `since` on, at these heights. */
  const every500 = (heights: number[], since = 0) =>
    heights.map((amsl, index) => at(amsl, since + index * 500));

  test('average the reports and count each one once', () => {
    const reports = every500([10, 10.02, 10.04, 10.02, 10, 10.02, 10.04]);
    expect(read([...reports, ...reports.slice(-1)])).toEqual({
      amsl: expect.closeTo(10.02),
      samples: 7,
    });
  });

  test('reports of less than three seconds are no reading', () => {
    expect(read(every500([10, 10, 10, 10, 10, 10]))).toEqual({
      missing: 'noHeight',
    });
    expect(read([at(10, 1000), at(10, 4000)])).toEqual({ missing: 'noHeight' });
    expect(read([0, 2000, 4000].map((time) => at(10, time)))).toMatchObject({
      samples: 3,
    });
  });

  test('a position that stays the same while heartbeats arrive is no reading', () => {
    expect(read([at(10, 1, 1), at(10, 1, 2), at(10, 1, 3)])).toEqual({
      missing: 'noHeight',
    });
  });

  test('a position from before the drone was moved does not count', () => {
    const old = at(10.5, 1000, 3001);
    const now = every500([10, 10, 10, 10, 10, 10, 10], 3100);
    expect(read([old, ...now])).toMatchObject({ amsl: 10, samples: 7 });
    expect(read([old, ...now.slice(1)])).toEqual({ missing: 'noHeight' });
  });

  test('a wobble does not matter once the drone stood calm', () => {
    const calm = [10, 10, 10, 10, 10, 10, 10];
    expect(read(every500([10.06, 9.98, ...calm]))).toMatchObject({ amsl: 10 });
    expect(read(every500([...calm, 10.03, 9.96]))).toMatchObject({
      amsl: expect.closeTo(10),
    });
    expect(read(every500([10, 10.06, 10, 10.06, 10, 10.06, 10]))).toEqual({
      missing: 'moving',
    });
  });

  test('a carried drone has no height until it stands calm in its new place', () => {
    const before = [10, 10, 10, 10, 10, 10, 10];
    const carried = [10.4, 11, 10.7];
    const after = [10.3, 10.3, 10.3, 10.3, 10.3, 10.3, 10.3];
    expect(read(every500([...before, ...carried]))).toEqual({
      missing: 'moving',
    });
    expect(read(every500([...before, ...carried, ...after.slice(1)]))).toEqual({
      missing: 'moving',
    });
    expect(read(every500([...before, ...carried, ...after]))).toMatchObject({
      amsl: expect.closeTo(10.3),
      samples: 7,
    });
  });

  test('are complete once every drone that reports at rest was calm', () => {
    const samples: HeightSamples = {};
    const add = (id: string, reports: StoredUAV[]) => {
      for (const uav of reports) {
        addSamples(samples, { [id]: uav }, [id]);
      }
    };
    const resting = { 1: at(10, 1), 2: at(10, 1), silent: drone({}) };
    add('1', every500([10, 10, 10, 10, 10, 10, 10]));
    expect(isEveryDroneCalm(samples, resting, ['1', 'silent'])).toBe(true);
    add('2', every500([10, 10, 10]));
    expect(isEveryDroneCalm(samples, resting, ['1', '2'])).toBe(false);
    const asleep = drone({ errors: [UAVErrorCode.SLEEPING] });
    expect(
      isEveryDroneCalm(samples, { ...resting, 2: asleep }, ['1', '2'])
    ).toBe(true);
  });

  test('leave out drones that are asleep, gone, armed or have no position', () => {
    const uavs = {
      asleep: drone({ errors: [UAVErrorCode.SLEEPING] }),
      gone: drone({ age: UAVAge.GONE }),
      armed: drone({ armed: true }),
      lost: drone({}),
    };
    const ids = [...Object.keys(uavs), 'unknown'];
    const samples: HeightSamples = {};
    addSamples(samples, uavs, ids);
    expect(samples).toEqual({});
    expect(averageSamples(samples, uavs, ids)).toEqual({
      asleep: { missing: 'asleep' },
      gone: { missing: 'offline' },
      armed: { missing: 'armed' },
      lost: { missing: 'noHeight' },
      unknown: { missing: 'offline' },
    });
  });
});

describe('side view', () => {
  test('puts everything at its height above the hall floor', () => {
    const pads = plannedPads(0, 0.5, 0);
    const evaluation = evaluate(
      [0, 0.5, 0],
      [0.8 + TAG, 1.3 + TAG, 1.1 + TAG],
      { stageHeight: 1 }
    );
    const view = sideView(pads, evaluation, 1, 600);
    expect(view).toMatchObject({ hasFloor: true, stage: 1, bottom: 0 });
    const [low, high] = view.groups;
    expect(low.planned).toBe(1);
    expect(high.planned).toBe(1.5);
    expect(low.drones.map(({ height }) => height)).toEqual([
      expect.closeTo(0.8),
      expect.closeTo(1.1),
    ]);
    expect(low.drones.map(({ state }) => state)).toEqual(['inside', 'check']);
    expect(low.onPad?.from).toBeCloseTo(0.65);
    expect(low.allowed?.from).toBeCloseTo(0.5);
    expect(low.allowed?.to).toBeCloseTo(1.15);
    expect(high.right).toBeCloseTo(600);
  });

  test('says how far a group is off plan only when all of it is inside', () => {
    const view = (...tags: number[]) => {
      const pads = [0, 0.5, 0, 0.5];
      const evaluation = evaluate(
        pads,
        tags.map((tag) => tag + TAG)
      );
      return sideView(plannedPads(...pads), evaluation, 0, 600).groups;
    };
    expect(view(0.05, 0.55, 0.05, 0.55).map(({ offset }) => offset)).toEqual([
      expect.closeTo(0.05),
      expect.closeTo(0.05),
    ]);
    expect(view(0.05, 0.55, 0.05, 0.2).map(({ offset }) => offset)).toEqual([
      expect.closeTo(0.05),
      undefined,
    ]);
  });

  test('shows the plan alone before the first reading', () => {
    const view = sideView(plannedPads(0, 0), undefined, undefined, 600);
    expect(view.hasFloor).toBe(false);
    expect(view.groups[0].drones.map(({ state }) => state)).toEqual([
      'unread',
      'unread',
    ]);
  });

  test('keeps 40 drones and a small group inside the width', () => {
    const { groups } = sideView(
      plannedPads(...Array.from({ length: 40 }, () => 0), 0.5),
      undefined,
      0,
      600
    );
    expect(groups[1].right - groups[1].left).toBe(72);
    expect(groups[1].right).toBeCloseTo(600);
  });
});
