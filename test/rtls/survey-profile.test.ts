import { describe, expect, test } from '@jest/globals';

import {
  parseSurveyProfile,
  plannedInFrame,
  type RtlsSurveyProfile,
} from '~/features/rtls/survey-profile';

import { BOX_A, BOX_A_PROFILE } from './survey-profile-fixture';

type Raw = Record<string, unknown>;

/** Box A with some members replaced. */
const boxA = (change: Raw = {}): Raw => ({
  ...structuredClone(BOX_A),
  ...change,
});

/** Box A with one anchor's members replaced. */
const withAnchor = (slot: number, change: Raw): Raw =>
  boxA({
    anchors: BOX_A.anchors.map((anchor) =>
      anchor.slot === slot ? { ...anchor, ...change } : anchor
    ),
  });

const errorOf = (raw: unknown) => parseSurveyProfile(raw).error;

describe('parseSurveyProfile', () => {
  test('reads Box A, anchors in slot order', () => {
    const shuffled = boxA({ anchors: [...BOX_A.anchors].reverse() });
    const { profile, error } = parseSurveyProfile(shuffled);
    expect(error).toBeUndefined();
    expect(profile?.anchors.map(({ slot }) => slot)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(profile).toMatchObject({
      name: 'Llotja Box A',
      venue: 'llotja-salo-contractacions',
      frame: { origin: 0, xAxis: 1, yPositive: 2 },
      tiers: ['low', 'top'],
    });
    expect(profile?.anchors[0]).toEqual({
      slot: 0,
      name: 'back-street low',
      plan: [29, 5],
      height: 0.65,
      tier: 'low',
      initiator: true,
    });
    expect(profile?.anchors[2].initiator).toBeUndefined();
  });

  test('the optional members may be left out', () => {
    const bare = boxA({
      venue: undefined,
      frame: { origin: 0, xAxis: 1 },
      anchors: BOX_A.anchors.map(({ slot, plan, height, tier }) => ({
        slot,
        plan,
        height,
        tier,
      })),
    });
    expect(errorOf(bare)).toBeUndefined();
  });

  test.each<[string, unknown, string]>([
    ['not an object', [], 'format'],
    ['another format', boxA({ format: 'skyc' }), 'format'],
    ['another version', boxA({ version: 2 }), 'version'],
    ['no name', boxA({ name: ' ' }), 'name'],
    [
      'too few anchors',
      boxA({ anchors: BOX_A.anchors.slice(0, 2) }),
      'anchorCount',
    ],
    [
      'too many anchors',
      boxA({ anchors: [...BOX_A.anchors, { ...BOX_A.anchors[7], slot: 0 }] }),
      'anchorCount',
    ],
    ['a slot past A7', withAnchor(7, { slot: 8 }), 'slot'],
    ['a slot that is no integer', withAnchor(7, { slot: 6.5 }), 'slot'],
    ['a slot twice', withAnchor(7, { slot: 6 }), 'slotTwice'],
    ['a plan point not finite', withAnchor(3, { plan: [1, null] }), 'number'],
    ['a plan point of three', withAnchor(3, { plan: [1, 2, 3] }), 'number'],
    ['a height that is text', withAnchor(3, { height: '0.65' }), 'number'],
    ['an unknown tier', withAnchor(3, { tier: 'mid' }), 'tier'],
    ['no tiers', boxA({ tiers: [] }), 'tiers'],
    ['a tier twice', boxA({ tiers: ['low', 'low'] }), 'tiers'],
    ['a blank tier', boxA({ tiers: ['low', ''] }), 'tiers'],
    ['tiers highest first', boxA({ tiers: ['top', 'low'] }), 'tierOrder'],
    [
      'a frame slot not listed',
      boxA({ anchors: BOX_A.anchors.slice(1), frame: { origin: 0, xAxis: 1 } }),
      'frameSlot',
    ],
    [
      'origin and +x one slot',
      boxA({ frame: { origin: 0, xAxis: 0 } }),
      'frameApart',
    ],
    // A4 stands right above A0
    [
      'origin and +x on one spot',
      boxA({ frame: { origin: 0, xAxis: 4 } }),
      'frameApart',
    ],
    [
      '+y is a frame anchor',
      boxA({ frame: { origin: 0, xAxis: 1, yPositive: 1 } }),
      'yPositive',
    ],
    [
      '+y on the -y side: a mirrored file',
      boxA({ frame: { origin: 1, xAxis: 0, yPositive: 2 } }),
      'yPositive',
    ],
    ['a skipped pair of one slot', boxA({ skipPairs: [[2, 2]] }), 'skipPair'],
    ['a skipped pair of three', boxA({ skipPairs: [[1, 2, 3]] }), 'skipPair'],
    [
      'a skipped pair with an unlisted slot',
      boxA({ anchors: BOX_A.anchors.slice(0, 6), skipPairs: [[0, 7]] }),
      'skipPair',
    ],
    [
      'skipped pairs that are no list',
      boxA({ skipPairs: { 0: 5 } }),
      'skipPair',
    ],
  ])('refuses %s', (_name, raw, code) => {
    expect(errorOf(raw)?.key).toBe(`rtlsSurvey.profile.invalid.${code}`);
  });

  test('names the anchor that keeps too few links', () => {
    // A0 of eight keeps 7 links; skipping five leaves it two
    const error = errorOf(
      boxA({
        skipPairs: [
          [0, 1],
          [0, 2],
          [0, 3],
          [0, 4],
          [5, 0],
        ],
      })
    );
    expect(error).toEqual({
      key: 'rtlsSurvey.profile.invalid.links',
      detail: { anchor: 'A0', links: 2, needed: 3 },
    });
  });

  test('three anchors need two links each', () => {
    const three = boxA({
      anchors: BOX_A.anchors.slice(0, 3),
      frame: { origin: 0, xAxis: 1 },
    });
    expect(errorOf(three)).toBeUndefined();
    expect(errorOf({ ...three, skipPairs: [[0, 2]] })?.detail).toEqual({
      anchor: 'A0',
      links: 1,
      needed: 2,
    });
  });

  test('skipped pairs come back ascending, sorted and once each', () => {
    const { profile } = parseSurveyProfile(
      boxA({
        skipPairs: [
          [5, 0],
          [2, 1],
          [0, 5],
        ],
      })
    );
    expect(profile?.skipPairs).toEqual([
      [0, 5],
      [1, 2],
    ]);
  });
});

describe('plannedInFrame', () => {
  const near = (actual: number, expected: number): void => {
    expect(actual).toBeCloseTo(expected, 6);
  };

  test('Box A in its own frame', () => {
    const planned = plannedInFrame(BOX_A_PROFILE, 0, 1)!;
    near(planned[0].x, 0);
    near(planned[0].y, 0);
    near(planned[0].z, 0);
    // A1 is 16.03 m away along +x
    near(planned[1].x, Math.hypot(16, 1));
    near(planned[1].y, 0);
    // A2 is on the +y side: that is why it is +y
    expect(planned[2].y).toBeGreaterThan(11);
    near(Math.hypot(planned[2].x, planned[2].y), 11.12);
    // the top tier stands 6.65 m higher: z is down
    near(planned[4].x, 0);
    near(planned[4].z, -6.65);
    near(planned[7].z, -6.65);
  });

  test('with +x towards -x on paper, y is plan y', () => {
    const square: Pick<RtlsSurveyProfile, 'anchors'> = {
      anchors: [
        { slot: 0, plan: [10, 2], height: 1, tier: 'low' },
        { slot: 1, plan: [4, 2], height: 1, tier: 'low' },
        { slot: 2, plan: [7, 9], height: 3, tier: 'top' },
      ],
    };
    const planned = plannedInFrame(square, 0, 1)!;
    expect(planned[1]).toEqual({ x: 6, y: 0, z: 0 });
    expect(planned[2]).toEqual({ x: 3, y: 7, z: -2 });
  });

  test('z = 0 is the common height of the origin’s tier, as the server has it', () => {
    const uneven: Pick<RtlsSurveyProfile, 'anchors'> = {
      anchors: [
        { slot: 0, plan: [0, 0], height: 0.6, tier: 'low' },
        { slot: 1, plan: [5, 0], height: 0.8, tier: 'low' },
        { slot: 2, plan: [0, 5], height: 0.7, tier: 'low' },
        { slot: 4, plan: [0, 0], height: 7.7, tier: 'top' },
      ],
    };
    const planned = plannedInFrame(uneven, 0, 1)!;
    // z is down: the origin stands 10 cm under its tier's height
    expect(planned[0].z).toBeCloseTo(0.1, 9);
    expect(planned[1].z).toBeCloseTo(-0.1, 9);
    expect(planned[2].z).toBeCloseTo(0, 9);
    expect(planned[4].z).toBeCloseTo(-7, 9);
  });

  test('none for a slot the profile does not list', () => {
    expect(plannedInFrame(BOX_A_PROFILE, 0, 9)).toBeUndefined();
    expect(plannedInFrame(BOX_A_PROFILE, 9, 1)).toBeUndefined();
  });

  test('none for frame anchors planned on one spot', () => {
    expect(plannedInFrame(BOX_A_PROFILE, 0, 4)).toBeUndefined();
  });
});
