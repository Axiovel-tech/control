import { describe, expect, test } from '@jest/globals';

import { pairsNeedALook } from '~/features/rtls/survey';
import { mapRtlsSurvey } from '~/features/rtls/survey-messages';
import {
  plannedInFrame,
  type PlannedPoint,
} from '~/features/rtls/survey-profile';
import {
  compareWithPlan,
  planLevel,
} from '~/features/rtls/survey-profile-compare';

import { BOX_A_PROFILE } from './survey-profile-fixture';

/** Box A planned in its own frame, by slot. */
const PLANNED = plannedInFrame(BOX_A_PROFILE, 0, 1)!;

/** Anchor 101 + slot in each slot. */
const SLOT_OF = new Map(
  BOX_A_PROFILE.anchors.map(({ slot }) => [String(101 + slot), slot])
);

/** The fit by anchor ID that puts each slot where `place` says. */
const fitted = (
  place: (point: PlannedPoint, slot: number) => PlannedPoint
): Record<string, PlannedPoint> =>
  Object.fromEntries(
    Object.entries(PLANNED).map(([slot, point]) => [
      String(101 + Number(slot)),
      place(point, Number(slot)),
    ])
  );

const compare = (fit: Record<string, PlannedPoint>, framed = true) =>
  compareWithPlan(fit, PLANNED, SLOT_OF, framed)!;

/** The fit with the anchors in slots `a` and `b` standing in each other's place. */
const exchanged = (a: number, b: number) =>
  fitted((point, slot) =>
    slot === a ? PLANNED[b] : slot === b ? PLANNED[a] : point
  );

/** The fit mirrored: the server read the frame's sides the wrong way round. */
const mirrored = (
  fit: Record<string, PlannedPoint>,
  axis: 'y' | 'z'
): Record<string, PlannedPoint> =>
  Object.fromEntries(
    Object.entries(fit).map(([id, point]) => [
      id,
      { ...point, [axis]: -point[axis] },
    ])
  );

describe('compareWithPlan', () => {
  test('a cell where planned matches', () => {
    const comparison = compare(fitted((point) => point));
    expect(comparison.shape.rmsM).toBeCloseTo(0, 9);
    expect(comparison.shape.level).toBe('ok');
    expect(comparison.anchors).toHaveLength(8);
    for (const anchor of comparison.anchors) {
      expect(anchor.offset?.offsetM).toBeCloseTo(0, 9);
      expect(anchor.level).toBe('ok');
    }
    expect(comparison.swapped).toBeUndefined();
    expect(comparison.misplaced).toEqual([]);
  });

  test('one anchor 5 cm off and 2 cm low', () => {
    const comparison = compare(
      fitted((point, slot) =>
        slot === 6 ? { ...point, y: point.y + 0.05, z: point.z + 0.02 } : point
      )
    );
    const a6 = comparison.anchors.find(({ slot }) => slot === 6)!;
    expect(a6.offset?.dx).toBeCloseTo(0, 9);
    expect(a6.offset?.dy).toBeCloseTo(0.05, 9);
    expect(a6.offset?.horizontalM).toBeCloseTo(0.05, 9);
    // z is down: 2 cm more z is 2 cm lower
    expect(a6.offset?.heightM).toBeCloseTo(-0.02, 9);
    expect(a6.level).toBe('ok');
    expect(comparison.shape.worst).toBe('107');
    expect(comparison.shape.worstM).toBeLessThan(0.05);
  });

  test('a cell turned and shifted keeps its shape but is off its spots', () => {
    const angle = 0.3;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const comparison = compare(
      fitted(({ x, y, z }) => ({
        x: x * cos - y * sin + 2,
        y: x * sin + y * cos - 1,
        z: z + 0.4,
      }))
    );
    expect(comparison.shape.rmsM).toBeCloseTo(0, 9);
    expect(comparison.shape.worstM).toBeCloseTo(0, 9);
    expect(comparison.shape.level).toBe('ok');
    expect(comparison.anchors[0].offset?.horizontalM).toBeCloseTo(
      Math.hypot(2, 1),
      9
    );
    expect(comparison.anchors[7].level).toBe('alarm');
    expect(comparison.swapped).toBeUndefined();
    expect(comparison.misplaced).toEqual([]);
  });

  test('two anchors standing in each other’s place look swapped', () => {
    const comparison = compare(exchanged(2, 3));
    expect(comparison.swapped).toEqual(['103', '104']);
    expect(comparison.misplaced).toEqual([]);
    expect(comparison.shape.level).toBe('alarm');
  });

  test('the two frame anchors exchanged, with the fit mirrored in y', () => {
    const comparison = compare(mirrored(exchanged(0, 1), 'y'));
    expect(comparison.swapped).toEqual(['101', '102']);
    expect(comparison.misplaced).toEqual([]);
    // the shape shown is the turned one, which no mirror fits
    expect(comparison.shape.level).toBe('alarm');
  });

  test('an anchor and the one above it exchanged, with the fit mirrored in z', () => {
    const comparison = compare(mirrored(exchanged(0, 4), 'z'));
    expect(comparison.swapped).toEqual(['101', '105']);
    expect(comparison.misplaced).toEqual([]);
  });

  test('a fit mirrored as a whole has nothing swapped or misplaced', () => {
    const comparison = compare(
      mirrored(
        fitted((point) => point),
        'y'
      )
    );
    expect(comparison.swapped).toBeUndefined();
    expect(comparison.misplaced).toEqual([]);
  });

  test('a frame the plan cannot be expressed in gives no offsets', () => {
    const comparison = compare(exchanged(2, 3), false);
    expect(comparison.anchors.every(({ offset }) => offset === undefined)).toBe(
      true
    );
    expect(comparison.swapped).toEqual(['103', '104']);
    expect(comparison.anchors[0].level).toBe('ok');
    expect(comparison.anchors[2].level).toBe('alarm');
  });

  test('an anchor far from its spot, with no swap to explain it, is misplaced', () => {
    const comparison = compare(
      fitted((point, slot) =>
        slot === 5 ? { ...point, x: point.x + 3.2 } : point
      )
    );
    expect(comparison.swapped).toBeUndefined();
    expect(comparison.misplaced).toEqual(['106']);
    expect(comparison.shape.worst).toBe('106');
  });

  test('half a metre off is a notice, not a swap', () => {
    const comparison = compare(
      fitted((point, slot) =>
        slot === 2 ? { ...point, x: point.x + 0.5 } : point
      )
    );
    const a2 = comparison.anchors.find(({ slot }) => slot === 2)!;
    expect(a2.level).toBe('notice');
    expect(comparison.swapped).toBeUndefined();
    expect(comparison.misplaced).toEqual([]);
  });

  test('only anchors both fitted and planned take part, three at least', () => {
    const fit = fitted((point) => point);
    const two = Object.fromEntries(Object.entries(fit).slice(0, 2));
    expect(compareWithPlan(two, PLANNED, SLOT_OF, true)).toBeUndefined();
    const withStranger = { ...fit, '999': { x: 0, y: 0, z: 0 } };
    expect(compare(withStranger).anchors).toHaveLength(8);
  });

  test('levels', () => {
    expect(planLevel(0.3)).toBe('ok');
    expect(planLevel(0.31)).toBe('notice');
    expect(planLevel(1)).toBe('notice');
    expect(planLevel(1.01)).toBe('alarm');
  });
});

describe('skipped pairs from the server', () => {
  const READY = {
    state: 'ready',
    anchors: [101, 102, 103],
    pairs: [
      { a: 101, b: 102, rangeM: 4, fittedM: 4.001, residualM: 0.001 },
      {
        a: 101,
        b: 103,
        rangeM: 6,
        fittedM: 5.2,
        residualM: -0.8,
        skipped: true,
      },
    ],
    gate: { blocked: [], warnings: [] },
    frame: { preset: 'two-tiers' },
    skipPairs: [
      [103, 101],
      [102, 'x'],
      [104, 104],
    ],
  };

  test('the echo is read ascending, without what is no pair', () => {
    expect(mapRtlsSurvey(READY)?.basis?.skipPairs).toEqual([[101, 103]]);
  });

  test('a skipped pair is marked and does not open the pair table', () => {
    const survey = mapRtlsSurvey(READY)!;
    expect(survey.pairs[0]).not.toHaveProperty('skipped');
    expect(survey.pairs[1].skipped).toBe(true);
    expect(pairsNeedALook(survey)).toBe(false);
    expect(
      pairsNeedALook({
        ...survey,
        pairs: [{ ...survey.pairs[1], skipped: undefined }],
      })
    ).toBe(true);
  });
});
