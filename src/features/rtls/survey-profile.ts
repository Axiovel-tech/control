/**
 * @file Survey profiles: a JSON file that says where each anchor of a cell is
 * planned to stand, read and checked here, and what the survey page takes
 * from it. Slots are the anchors' slots in their cell (A0..A7).
 *
 * Each geometry has its own metric coordinates, independent of any venue
 * drawing. Only the relative positions and the declared anchor frame
 * determine the survey sketch.
 */

import { type NePoint } from './pos-view-utils';
import { type RtlsSurveyFitBasis, type RtlsSurveyTarget } from './survey-frame';
import {
  roundCm,
  type RtlsSurveyAnchor,
  type RtlsSurveySketch,
} from './survey-sketch';
import { isRecord, toNumber, toText } from './wire-values';

export type RtlsSurveyProfileAnchor = {
  slot: number;
  name?: string;
  /** Plan coordinates, metres: x right, y up on paper. */
  plan: [number, number];
  /** Metres above the floor. */
  height: number;
  tier: string;
  /** Leads a ranging round of its own; written with the commit. */
  initiator?: boolean;
};

export type RtlsSurveyProfile = {
  format: 'axio-survey-profile';
  version: 1;
  name: string;
  /** Optional metadata from earlier files. Never used to place the venue. */
  venue?: string;
  frame: { origin: number; xAxis: number; yPositive?: number };
  /** Height tiers, lowest first. */
  tiers: string[];
  /** In slot order. */
  anchors: RtlsSurveyProfileAnchor[];
  /** Slot pairs that are not ranged, each ascending. */
  skipPairs?: Array<[number, number]>;
};

/** Why a file is not a profile: an i18n key and what it interpolates. */
export type RtlsSurveyProfileError = {
  key: string;
  detail: Record<string, string | number>;
};

export type ParsedSurveyProfile =
  | { profile: RtlsSurveyProfile; error?: undefined }
  | { profile?: undefined; error: RtlsSurveyProfileError };

/** A planned position in a declared frame (z down), metres. */
export type PlannedPoint = { x: number; y: number; z: number };

const FORMAT = 'axio-survey-profile';
const VERSION = 1;
const MIN_ANCHORS = 3;
const MAX_ANCHORS = 8;
const SLOTS = 8;

/** The slot of the time reference, always the first initiator of its cell. */
const TIME_REFERENCE_SLOT = 0;

/** How many initiators a commit writes at most beside the time reference. */
const MAX_FURTHER_INITIATORS = 3;

/** How far apart the origin and +x anchors must be planned, metres. */
const FRAME_APART_M = 0.1;

/** How far on the +y side the +y anchor must be planned, metres. */
const Y_POSITIVE_MIN_M = 0.1;

/** The links each anchor keeps at least: what the server's fit needs. */
const MIN_LINKS = 3;

class ProfileProblem extends Error {
  constructor(
    readonly code: string,
    readonly detail: Record<string, string | number> = {}
  ) {
    super(code);
  }
}

const fail = (
  code: string,
  detail?: Record<string, string | number>
): never => {
  throw new ProfileProblem(code, detail);
};

const slotName = (slot: number): string => `A${slot}`;

const toSlot = (value: unknown): number => {
  const slot = toNumber(value);
  return slot !== undefined &&
    Number.isInteger(slot) &&
    slot >= 0 &&
    slot < SLOTS
    ? slot
    : fail('slot', { value: JSON.stringify(value) ?? String(value) });
};

const readTiers = (value: unknown): string[] => {
  const tiers = Array.isArray(value) ? value.map(toText) : [];
  if (tiers.length === 0 || tiers.some((tier) => !tier)) {
    return fail('tiers');
  }
  const names = tiers.filter((tier): tier is string => tier !== undefined);
  return new Set(names).size === names.length ? names : fail('tiers');
};

const readAnchor = (
  raw: unknown,
  tiers: readonly string[]
): RtlsSurveyProfileAnchor => {
  if (!isRecord(raw)) {
    return fail('anchor');
  }
  const slot = toSlot(raw.slot);
  const plan = Array.isArray(raw.plan) ? raw.plan.map(toNumber) : [];
  const [x, y] = plan;
  const height = toNumber(raw.height);
  if (plan.length !== 2 || x === undefined || y === undefined) {
    return fail('number', { anchor: slotName(slot), field: 'plan' });
  }
  if (height === undefined) {
    return fail('number', { anchor: slotName(slot), field: 'height' });
  }
  const tier = toText(raw.tier);
  if (tier === undefined || !tiers.includes(tier)) {
    return fail('tier', { anchor: slotName(slot), tier: String(raw.tier) });
  }
  const name = toText(raw.name);
  return {
    slot,
    ...(name === undefined ? {} : { name }),
    plan: [x, y],
    height,
    tier,
    ...(raw.initiator === true ? { initiator: true } : {}),
  };
};

const readAnchors = (
  value: unknown,
  tiers: readonly string[]
): RtlsSurveyProfileAnchor[] => {
  const raw = Array.isArray(value) ? value : [];
  if (raw.length < MIN_ANCHORS || raw.length > MAX_ANCHORS) {
    return fail('anchorCount', { count: raw.length });
  }
  const anchors = raw
    .map((entry) => readAnchor(entry, tiers))
    .sort((a, b) => a.slot - b.slot);
  const twice = anchors.find(
    (anchor, index) => index > 0 && anchors[index - 1].slot === anchor.slot
  );
  return twice === undefined
    ? anchors
    : fail('slotTwice', { anchor: slotName(twice.slot) });
};

/** The slots that initiate beside the time reference, in round order. */
const furtherInitiatorSlots = (
  anchors: readonly RtlsSurveyProfileAnchor[]
): number[] =>
  anchors.flatMap(({ initiator, slot }) =>
    initiator && slot !== TIME_REFERENCE_SLOT ? [slot] : []
  );

const checkInitiators = (anchors: readonly RtlsSurveyProfileAnchor[]): void => {
  if (furtherInitiatorSlots(anchors).length > MAX_FURTHER_INITIATORS) {
    fail('initiators', {
      anchor: slotName(TIME_REFERENCE_SLOT),
      max: MAX_FURTHER_INITIATORS,
    });
  }
};

/** The tiers must be lowest first by the mean height of their anchors. */
const checkTierOrder = (
  anchors: readonly RtlsSurveyProfileAnchor[],
  tiers: readonly string[]
): void => {
  const means = tiers.flatMap((tier) => {
    const heights = anchors
      .filter((anchor) => anchor.tier === tier)
      .map(({ height }) => height);
    return heights.length === 0
      ? []
      : [{ tier, mean: heights.reduce((a, b) => a + b, 0) / heights.length }];
  });
  const wrong = means.find(
    (entry, index) => index > 0 && means[index - 1].mean >= entry.mean
  );
  if (wrong !== undefined) {
    fail('tierOrder', { tier: wrong.tier });
  }
};

const planOf = (
  anchors: readonly RtlsSurveyProfileAnchor[],
  slot: number
): [number, number] | undefined =>
  anchors.find((anchor) => anchor.slot === slot)?.plan;

/**
 * Where each planned anchor stands in the frame whose origin is the anchor
 * in `originSlot` and whose +x goes through the one in `xAxisSlot`, by slot:
 * x along the line between them, y 90° clockwise from it seen from above,
 * z down from the common height of the origin's tier (the mean of its
 * anchors' planned heights), which is where the server puts z = 0.
 * `undefined` when either slot is not planned or both are planned on one
 * spot.
 */
export function plannedInFrame(
  profile: { anchors: readonly RtlsSurveyProfileAnchor[] },
  originSlot: number,
  xAxisSlot: number
): Record<number, PlannedPoint> | undefined {
  const origin = profile.anchors.find(({ slot }) => slot === originSlot);
  const axis = planOf(profile.anchors, xAxisSlot);
  if (origin === undefined || axis === undefined) {
    return undefined;
  }
  const [ox, oy] = origin.plan;
  const gap = Math.hypot(axis[0] - ox, axis[1] - oy);
  if (gap < FRAME_APART_M / 10) {
    return undefined;
  }
  const ux = (axis[0] - ox) / gap;
  const uy = (axis[1] - oy) / gap;
  const tier = profile.anchors.filter((anchor) => anchor.tier === origin.tier);
  const zeroHeight =
    tier.reduce((sum, { height }) => sum + height, 0) / tier.length;
  return Object.fromEntries(
    profile.anchors.map(({ slot, plan: [px, py], height }) => {
      const dx = px - ox;
      const dy = py - oy;
      // `+ 0` turns a -0 into 0
      return [
        slot,
        {
          x: dx * ux + dy * uy + 0,
          y: dx * uy - dy * ux + 0,
          z: zeroHeight - height + 0,
        },
      ];
    })
  );
}

const readFrame = (
  value: unknown,
  anchors: readonly RtlsSurveyProfileAnchor[]
): RtlsSurveyProfile['frame'] => {
  const raw = isRecord(value) ? value : {};
  const listed = (slot: number): number =>
    planOf(anchors, slot) === undefined
      ? fail('frameSlot', { anchor: slotName(slot) })
      : slot;
  const origin = listed(toSlot(raw.origin));
  const xAxis = listed(toSlot(raw.xAxis));
  const [ox, oy] = planOf(anchors, origin) ?? [0, 0];
  const [ax, ay] = planOf(anchors, xAxis) ?? [0, 0];
  if (origin === xAxis || Math.hypot(ax - ox, ay - oy) < FRAME_APART_M) {
    fail('frameApart');
  }
  if (raw.yPositive === undefined) {
    return { origin, xAxis };
  }
  const yPositive = listed(toSlot(raw.yPositive));
  const planned = plannedInFrame({ anchors }, origin, xAxis);
  if (
    yPositive === origin ||
    yPositive === xAxis ||
    (planned?.[yPositive].y ?? 0) <= Y_POSITIVE_MIN_M
  ) {
    fail('yPositive', { anchor: slotName(yPositive) });
  }
  return { origin, xAxis, yPositive };
};

const pairKey = ([a, b]: readonly [number, number]): string => `${a}-${b}`;

const readSkipPairs = (
  value: unknown,
  anchors: readonly RtlsSurveyProfileAnchor[]
): Array<[number, number]> | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const pairs = new Map<string, [number, number]>();
  for (const raw of Array.isArray(value) ? value : fail('skipPair')) {
    const [a, b] =
      Array.isArray(raw) && raw.length === 2 ? raw.map(toSlot) : [];
    if (
      a === undefined ||
      b === undefined ||
      a === b ||
      planOf(anchors, a) === undefined ||
      planOf(anchors, b) === undefined
    ) {
      fail('skipPair', { pair: JSON.stringify(raw) ?? String(raw) });
    }
    const pair: [number, number] = a < b ? [a, b] : [b, a];
    pairs.set(pairKey(pair), pair);
  }
  return [...pairs.values()].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
};

/** Every anchor keeps enough links to the others once the skips are out. */
const checkLinks = (
  anchors: readonly RtlsSurveyProfileAnchor[],
  skipPairs: ReadonlyArray<[number, number]>
): void => {
  const needed = Math.min(MIN_LINKS, anchors.length - 1);
  for (const { slot } of anchors) {
    const skipped = skipPairs.filter((pair) => pair.includes(slot)).length;
    const links = anchors.length - 1 - skipped;
    if (links < needed) {
      fail('links', { anchor: slotName(slot), links, needed });
    }
  }
};

const readProfile = (raw: unknown): RtlsSurveyProfile => {
  if (!isRecord(raw) || raw.format !== FORMAT) {
    return fail('format');
  }
  if (raw.version !== VERSION) {
    return fail('version', { version: String(raw.version) });
  }
  const name = toText(raw.name)?.trim();
  if (!name) {
    return fail('name');
  }
  const venue = toText(raw.venue);
  const tiers = readTiers(raw.tiers);
  const anchors = readAnchors(raw.anchors, tiers);
  checkTierOrder(anchors, tiers);
  checkInitiators(anchors);
  const frame = readFrame(raw.frame, anchors);
  const skipPairs = readSkipPairs(raw.skipPairs, anchors);
  checkLinks(anchors, skipPairs ?? []);
  return {
    format: FORMAT,
    version: VERSION,
    name,
    ...(venue === undefined ? {} : { venue }),
    frame,
    tiers,
    anchors,
    ...(skipPairs === undefined ? {} : { skipPairs }),
  };
};

/**
 * Reads a profile from the parsed JSON of a file: the profile, with its
 * anchors in slot order and its skipped pairs ascending, or why it is none.
 */
export function parseSurveyProfile(raw: unknown): ParsedSurveyProfile {
  try {
    return { profile: readProfile(raw) };
  } catch (error) {
    if (error instanceof ProfileProblem) {
      return {
        error: {
          key: `rtlsSurvey.profile.invalid.${error.code}`,
          detail: error.detail,
        },
      };
    }
    throw error;
  }
}

/** The anchor of `anchors` in each slot of the profile, by slot. */
export const anchorsBySlot = <Anchor extends RtlsSurveyAnchor>(
  profile: RtlsSurveyProfile,
  anchors: readonly Anchor[]
): Map<number, Anchor> =>
  new Map(
    profile.anchors.flatMap(({ slot }) => {
      const anchor = anchors.find((other) => other.slot === slot);
      return anchor === undefined ? [] : [[slot, anchor] as const];
    })
  );

/** The first initiator among `anchors`: the time reference of their cell. */
export const timeReferenceOf = (
  anchors: readonly RtlsSurveyAnchor[]
): string | undefined =>
  anchors.find(({ slot }) => slot === TIME_REFERENCE_SLOT)?.id;

/** What a commit writes as the initiators beside the time reference. */
export type PlannedInitiators = {
  /** System IDs, in round order. */
  ids: string[];
  /** Planned initiators that are not among the measured anchors. */
  missingSlots: number[];
};

/**
 * The initiators the profile plans among the `measured` anchors; `undefined`
 * without a profile that names any, which leaves the anchors' own as they are.
 */
export function plannedInitiators(
  profile: RtlsSurveyProfile | undefined,
  measured: readonly RtlsSurveyAnchor[]
): PlannedInitiators | undefined {
  if (!profile?.anchors.some(({ initiator }) => initiator)) {
    return undefined;
  }
  const bySlot = anchorsBySlot(profile, measured);
  const slots = furtherInitiatorSlots(profile.anchors);
  return {
    ids: slots.flatMap((slot) => bySlot.get(slot)?.id ?? []),
    missingSlots: slots.filter((slot) => !bySlot.has(slot)),
  };
}

/**
 * The sketch of a cell with what the profile says filled in where it says
 * nothing: for each anchor in a slot of the profile its planned spot, drawn
 * in the profile's own frame with north as +x, and its height group (the
 * index of its tier), the names of the tiers past Upper, and the origin and
 * +x anchors. The planned +y anchor is declared only while the operator has
 * drawn nothing: after a drag the drawing says which side +y is on. What
 * the operator chose stays, and an untouched standard cell is the
 * operator's choice. An anchor that stores the survey
 * `keptSurveyId` (one committed while the profile was loaded) is shown where
 * it stores itself instead.
 */
export function withProfileDefaults(
  sketch: RtlsSurveySketch,
  profile: RtlsSurveyProfile,
  anchors: readonly RtlsSurveyAnchor[],
  keptSurveyId?: number
): RtlsSurveySketch {
  const { frame } = profile;
  const planned = plannedInFrame(profile, frame.origin, frame.xAxis);
  if (sketch.standard || planned === undefined) {
    return sketch;
  }
  const positions: Record<string, NePoint> = { ...sketch.positions };
  const groupOf = { ...sketch.groupOf };
  const bySlot = anchorsBySlot(profile, anchors);
  for (const { slot, tier } of profile.anchors) {
    const anchor = bySlot.get(slot);
    if (anchor === undefined) {
      continue;
    }
    const kept = keptSurveyId !== undefined && anchor.surveyId === keptSurveyId;
    if (!(anchor.id in positions) && !kept) {
      const { x, y } = planned[slot];
      positions[anchor.id] = { north: roundCm(x), east: roundCm(y) };
    }
    groupOf[anchor.id] ??= profile.tiers.indexOf(tier);
  }
  const named = profile.tiers.slice(2);
  const origin = sketch.origin ?? bySlot.get(frame.origin)?.id;
  const xAxis = sketch.xAxis ?? bySlot.get(frame.xAxis)?.id;
  // the planned +y side holds only in the profile's own frame, as planned
  const ownFrame =
    Object.keys(sketch.positions).length === 0 &&
    origin === bySlot.get(frame.origin)?.id &&
    xAxis === bySlot.get(frame.xAxis)?.id;
  const yPositive =
    sketch.yPositive ??
    (ownFrame && frame.yPositive !== undefined
      ? bySlot.get(frame.yPositive)?.id
      : undefined);
  return {
    ...sketch,
    positions,
    groupOf,
    groups: Array.from(
      { length: Math.max(sketch.groups.length, named.length) },
      (_, index) => sketch.groups[index] || named[index] || ''
    ),
    origin,
    xAxis,
    yPositive,
  };
}

/**
 * The profile's skipped pairs among `group`, by system ID: each pair
 * ascending and the list sorted. None without a profile.
 */
export function skipPairsOf(
  profile: RtlsSurveyProfile | undefined,
  group: readonly RtlsSurveyAnchor[]
): Array<[number, number]> {
  if (profile === undefined) {
    return [];
  }
  const bySlot = anchorsBySlot(profile, group);
  return (profile.skipPairs ?? [])
    .flatMap(([a, b]): Array<[number, number]> => {
      const first = bySlot.get(a);
      const second = bySlot.get(b);
      if (first === undefined || second === undefined) {
        return [];
      }
      const ids = [Number(first.id), Number(second.id)].sort((p, q) => p - q);
      return [[ids[0], ids[1]]];
    })
    .sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/**
 * The skipped pairs a refit of `measured` sends: those of the profile loaded
 * into the cell, else those the held fit was made with (`held`), so that a
 * client without the profile refits the fit as it is.
 */
export const refitSkipPairs = (
  profile: RtlsSurveyProfile | undefined,
  held: RtlsSurveyFitBasis | undefined,
  measured: readonly RtlsSurveyAnchor[]
): Array<[number, number]> =>
  profile === undefined
    ? [...(held?.skipPairs ?? [])]
    : skipPairsOf(profile, measured);

/** A start or a refit with the skipped pairs it sends. */
export const withSkipPairs = (
  target: RtlsSurveyTarget | undefined,
  skipPairs: Array<[number, number]>
): RtlsSurveyTarget | undefined =>
  target === undefined ? undefined : { ...target, skipPairs };
