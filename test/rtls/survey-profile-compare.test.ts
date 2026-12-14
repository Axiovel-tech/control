import { describe, expect, test } from '@jest/globals';

import { pairsNeedALook } from '~/features/rtls/survey';
import { mapRtlsSurvey } from '~/features/rtls/survey-messages';
import {
  plannedInFrame,
  type PlannedPoint,
} from '~/features/rtls/survey-profile';
import {
  changedVerticalPairs,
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

  /** A few centimetres of measurement noise, different for each anchor. */
  const noisy = (fit: Record<string, PlannedPoint>) =>
    Object.fromEntries(
      Object.entries(fit).map(([id, { x, y, z }], index) => [
        id,
        {
          x: x + 0.03 * Math.sin(index + 1),
          y: y + 0.03 * Math.cos(index + 2),
          z: z + 0.02 * Math.sin(3 * index),
        },
      ])
    );

  test.each<[string, Record<string, PlannedPoint>, [string, string]]>([
    ['two anchors in each other’s place', exchanged(2, 3), ['103', '104']],
    [
      'the two frame anchors, the fit mirrored in y',
      mirrored(exchanged(0, 1), 'y'),
      ['101', '102'],
    ],
    [
      'an anchor and the one above it, the fit mirrored in z',
      mirrored(exchanged(0, 4), 'z'),
      ['101', '105'],
    ],
  ])('a swap of %s shows the cell once it is accepted', (_name, fit, pair) => {
    const comparison = compare(noisy(fit));
    expect(comparison.swapped).toEqual(pair);
    expect(comparison.misplaced).toEqual([]);
    for (const { id, level, offset } of comparison.anchors) {
      expect(level).toBe(pair.includes(id) ? 'alarm' : 'ok');
      expect(offset).toBeUndefined();
    }
    // the rest of the cell is fine: centimetres
    expect(comparison.shape.rmsM).toBeGreaterThan(0.005);
    expect(comparison.shape.rmsM).toBeLessThan(0.1);
    expect(comparison.shape.level).toBe('ok');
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
    const comparison = compare(
      fitted((point, slot) =>
        slot === 5 ? { ...point, x: point.x + 3.2 } : point
      ),
      false
    );
    expect(comparison.anchors.every(({ offset }) => offset === undefined)).toBe(
      true
    );
    expect(comparison.misplaced).toEqual(['106']);
    // the levels are of the distances from the planned shape
    expect(comparison.anchors[0].level).not.toBe('alarm');
    expect(comparison.anchors[5].level).toBe('alarm');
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

describe('changed vertical anchor pairs', () => {
  const planned = fitted((p) => p);
  const measured = fitted((p, slot) => {
    const point = slot < 4 ? p : PLANNED[4 + ((slot - 4 + 2) % 4)];
    return {
      ...point,
      x: point.x * 0.8 + (slot < 4 ? 0 : 0.08),
      y: point.y * 0.75,
    };
  });

  test('finds different upper anchors even when the measured room is smaller', () => {
    expect(changedVerticalPairs(planned, measured)).toEqual([
      { base: '101', expected: '105', found: '107' },
      { base: '102', expected: '106', found: '108' },
      { base: '103', expected: '107', found: '105' },
      { base: '104', expected: '108', found: '106' },
    ]);
    expect(changedVerticalPairs(planned, planned)).toEqual([]);
  });

  test('skips missing, ambiguous or same-height neighbours', () => {
    const missing = { ...measured };
    delete missing['107'];
    const extra = { ...measured, extra: measured['107'] };
    const level = {
      ...measured,
      '107': { ...measured['107'], z: measured['101'].z },
    };
    for (const points of [missing, extra, level]) {
      expect(
        changedVerticalPairs(planned, points).some(
          (pair) => pair.base === '101'
        )
      ).toBe(false);
    }
  });
});
