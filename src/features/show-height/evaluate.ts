/**
 * @file The show height and what the drones on their pads say about it.
 *
 * Heights are metres, up, in the anchors' frame, whose 0 is at `ORIGIN_ALT`.
 * The show's own 0 stands at `showZero` = floor + stage + tag. Unless the
 * operator entered the stage, it is as high as the drones stand. A drone's
 * offset is its measured height minus its planned one; the offset the fleet
 * has in common is its median, and what is left is the drone's own error. When
 * two halves of the fleet stand apart, their middle suits neither: the half
 * closer to the plan counts then.
 */

import clamp from 'lodash-es/clamp';

import {
  FLEET_NOTICE_M,
  FLEET_STRONG_M,
  GROUP_GAP_M,
  GROUP_SPREAD_M,
  MAX_PAD_OFFSET_M,
  MAX_STAGE_HEIGHT_M,
  MIN_CLEARANCE_M,
  PAD_CHECK_M,
  PAD_MARGIN_M,
  TAG_HEIGHT_M,
  UNCERTAIN_MARGIN_M,
} from './constants';
import type { NoFloorReason, SurveyHeights } from './floor';
import type { NoReadingReason, PadReading } from './reading';
import { median, roundMm, spread } from './statistics';

/** A drone assigned to a slot, with the pad the show plans for it. */
export type PlannedPad = { uavId: string; slot: number; pad: number };

export type DroneHeight = PlannedPad & {
  /** Height of its tag in the frame. */
  measured: number;
  /** Measured minus planned. */
  offset: number;
  /** The offset without the fleet's common one. */
  error: number;
  /** The drone will, or when just past its margin may, refuse to take off. */
  outside: boolean;
  /** Not outside, but far enough off that somebody should check its box. */
  toCheck: boolean;
};

export type UnreadDrone = PlannedPad & { missing: NoReadingReason };

/** The pads planned at one height; `offset` is the median of its drones. */
export type HeightGroup = { pad: number; uavIds: string[]; offset?: number };

export type HeightNoticeLevel = 'info' | 'warning' | 'strong';

export type HeightNotice =
  | { kind: 'noFloor'; level: 'warning'; reason: NoFloorReason }
  | { kind: 'commonOffset'; level: HeightNoticeLevel; offset: number }
  | { kind: 'stageMeasured'; level: HeightNoticeLevel; stageHeight: number }
  | { kind: 'lowClearance'; level: 'strong'; clearance: number }
  | { kind: 'fewRead'; level: 'strong'; read: number; total: number }
  | { kind: 'singleDrone'; level: 'warning' }
  | {
      kind: 'twoHeights';
      level: 'strong';
      difference: number;
      low: string[];
      high: string[];
    }
  | { kind: 'groupsDiffer'; level: 'warning'; difference: number }
  | { kind: 'groupSpread'; level: 'warning'; pad: number; difference: number }
  | { kind: 'tiersDiffer'; level: 'warning' };

/** A show height that is set and stays: drones are only checked against it. */
export type HeldShowHeight = {
  /** The show's 0 above mean sea level: what the drones get. */
  amslReference: number;
  /** The offset the fleet has in common (`c`). */
  commonOffset: number;
  /** The stage above the hall floor; absent when the floor is not known. */
  stageHeight?: number;
};

export type ShowHeightEvaluation = HeldShowHeight & {
  /** Where the show's 0 is in the frame (`S`). */
  showZero: number;
  /** The hall floor in the frame, when it is known. */
  floor?: number;
  /** Farthest from their pads first. */
  drones: DroneHeight[];
  unread: UnreadDrone[];
  /** Lowest pads first. */
  groups: HeightGroup[];
  notices: HeightNotice[];
};

/** The pads by planned height, lowest first. */
export function heightGroups(pads: readonly PlannedPad[]): HeightGroup[] {
  const groups: PlannedPad[][] = [];
  for (const pad of [...pads].sort((a, b) => a.pad - b.pad)) {
    const previous = groups.at(-1)?.at(-1);
    if (previous !== undefined && pad.pad - previous.pad < GROUP_GAP_M) {
      groups.at(-1)!.push(pad); // there is a last group: it held `previous`
    } else {
      groups.push([pad]);
    }
  }
  return groups.map((members) => ({
    pad: median(members.map(({ pad }) => pad)) ?? 0,
    uavIds: [...members]
      .sort((a, b) => a.slot - b.slot)
      .map(({ uavId }) => uavId),
  }));
}

type RaisedDrone = { planned: PlannedPad; raised: number };

/** One half of a fleet at two heights; `raised` is where most of it stands. */
type FleetHalf = { raised: number; uavIds: string[] };

/**
 * The lower and the upper half of the drones by how far they are raised, when
 * a gap wider than drones on one height differ lies between them.
 */
function twoHalves(
  drones: readonly RaisedDrone[]
): [FleetHalf, FleetHalf] | undefined {
  const sorted = [...drones].sort((a, b) => a.raised - b.raised);
  const middle = sorted.length / 2;
  if (
    middle < 1 ||
    !Number.isInteger(middle) ||
    roundMm(sorted[middle].raised - sorted[middle - 1].raised) <= PAD_CHECK_M
  ) {
    return undefined;
  }
  // a drone far from the rest of its half says nothing about that half
  const halfOf = (members: RaisedDrone[], nearest: number): FleetHalf => ({
    raised:
      median(
        members
          .map(({ raised }) => raised)
          .filter((raised) => Math.abs(raised - nearest) <= PAD_CHECK_M)
      ) ?? nearest,
    uavIds: [...members]
      .sort((a, b) => a.planned.slot - b.planned.slot)
      .map(({ planned }) => planned.uavId),
  });
  return [
    halfOf(sorted.slice(0, middle), sorted[middle - 1].raised),
    halfOf(sorted.slice(middle), sorted[middle].raised),
  ];
}

function droneHeight(
  planned: PlannedPad,
  measured: number,
  {
    showZero,
    commonOffset,
  }: Pick<ShowHeightEvaluation, 'showZero' | 'commonOffset'>
): DroneHeight {
  const offset = roundMm(measured - planned.pad - showZero);
  const error = roundMm(offset - commonOffset);
  const outside =
    Math.abs(error) > PAD_MARGIN_M || Math.abs(offset) > MAX_PAD_OFFSET_M;
  return {
    ...planned,
    measured: roundMm(measured),
    offset,
    error,
    outside,
    toCheck: !outside && Math.abs(error) > PAD_CHECK_M,
  };
}

/** Whether a drone outside its margin stands above it, not below. */
export const standsTooHigh = ({ error, offset }: DroneHeight): boolean =>
  (Math.abs(error) > PAD_MARGIN_M ? error : offset) > 0;

/** Whether a drone outside its margin is so close to it that it may take off. */
export const mayStillTakeOff = ({ error, offset }: DroneHeight): boolean =>
  roundMm(Math.abs(error) - PAD_MARGIN_M) <= UNCERTAIN_MARGIN_M &&
  roundMm(Math.abs(offset) - MAX_PAD_OFFSET_M) <= UNCERTAIN_MARGIN_M;

const levelOf = (height: number): HeightNoticeLevel =>
  Math.abs(height) > FLEET_STRONG_M
    ? 'strong'
    : Math.abs(height) > FLEET_NOTICE_M
      ? 'warning'
      : 'info';

/**
 * What the readings are worth as the height of the whole fleet; it does not
 * matter once a height is set.
 */
const readingNotices = (
  drones: readonly DroneHeight[],
  total: number,
  floor: number | undefined,
  halves: [FleetHalf, FleetHalf] | undefined
): HeightNotice[] => [
  ...(halves === undefined
    ? []
    : [
        {
          kind: 'twoHeights',
          level: 'strong',
          difference: roundMm(halves[1].raised - halves[0].raised),
          low: halves[0].uavIds,
          high: halves[1].uavIds,
        } as const,
      ]),
  ...(drones.length * 2 < total
    ? [
        {
          kind: 'fewRead',
          level: 'strong',
          read: drones.length,
          total,
        } as const,
      ]
    : []),
  ...(drones.length === 1 && floor === undefined
    ? [{ kind: 'singleDrone', level: 'warning' } as const]
    : []),
];

/**
 * The height group whose drones stand farthest apart. Those outside their
 * margin or to be checked do not count: they are named already.
 */
function groupSpreadNotices(
  groups: readonly HeightGroup[],
  drones: readonly DroneHeight[]
): HeightNotice[] {
  const [widest] = groups
    .map(({ pad, uavIds }) => ({
      pad,
      difference: roundMm(
        spread(
          drones.flatMap(({ uavId, outside, toCheck, offset }) =>
            !outside && !toCheck && uavIds.includes(uavId) ? offset : []
          )
        )
      ),
    }))
    .sort((a, b) => b.difference - a.difference);
  return widest !== undefined && widest.difference > PAD_CHECK_M
    ? [{ kind: 'groupSpread', level: 'warning', ...widest }]
    : [];
}

/** What the stage and the anchors are worth a word for. */
function noticesOf(
  { floor, noFloor, tiersDiffer }: SurveyHeights,
  commonOffset: number,
  measuredStage: number | undefined,
  groups: readonly HeightGroup[],
  lowest: number | undefined
): HeightNotice[] {
  const notices: HeightNotice[] = [];
  if (floor === undefined) {
    notices.push({
      kind: 'noFloor',
      level: 'warning',
      reason: noFloor ?? 'noProfile',
    });
  } else {
    notices.push(
      measuredStage
        ? {
            kind: 'stageMeasured',
            level: levelOf(measuredStage),
            stageHeight: measuredStage,
          }
        : {
            kind: 'commonOffset',
            level: levelOf(commonOffset),
            offset: commonOffset,
          }
    );
  }
  const clearance =
    lowest === undefined ? undefined : roundMm(lowest - commonOffset);
  if (clearance !== undefined && clearance < MIN_CLEARANCE_M) {
    notices.push({ kind: 'lowClearance', level: 'strong', clearance });
  }
  const difference = roundMm(
    spread(groups.flatMap(({ offset }) => (offset === undefined ? [] : offset)))
  );
  if (difference > GROUP_SPREAD_M) {
    notices.push({ kind: 'groupsDiffer', level: 'warning', difference });
  }
  if (tiersDiffer) {
    notices.push({ kind: 'tiersDiffer', level: 'warning' });
  }
  return notices;
}

const LEVELS: HeightNoticeLevel[] = ['strong', 'warning', 'info'];

/** What two halves apart say already, in other words. */
const SAME_AS_TWO_HEIGHTS: Array<HeightNotice['kind']> = [
  'groupsDiffer',
  'groupSpread',
];

const mostSeriousFirst = (notices: HeightNotice[]): HeightNotice[] =>
  notices.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));

/** Whether something is wrong; a high stage only has to be confirmed. */
export const isAlarming = ({ kind, level }: HeightNotice): boolean =>
  level === 'strong' && kind !== 'stageMeasured';

/** Whether the show height may only be set with an extra confirmation. */
export const needsConfirmation = (notices: readonly HeightNotice[]): boolean =>
  notices.some(({ level }) => level === 'strong');

/** Whether the server would take this height: it refuses larger offsets. */
export const canBeUploaded = ({
  commonOffset,
}: Pick<HeldShowHeight, 'commonOffset'>): boolean =>
  Math.abs(commonOffset) <= MAX_PAD_OFFSET_M;

const nearestToZero = (offsets: number[]): number =>
  offsets.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));

/**
 * Works out the show height from the hall floor and the stage height, or
 * without a floor from the drones themselves. `undefined` without a single
 * reading, and for a survey that measured no height: the drones then fly on
 * their barometers, which share no reference.
 */
export function evaluateShowHeight({
  pads,
  readings,
  survey,
  stageHeight,
  lowest,
  held,
}: {
  pads: readonly PlannedPad[];
  readings: Readonly<Record<string, PadReading>>;
  survey: SurveyHeights;
  /** What the operator entered; without it the drones give the stage. */
  stageHeight?: number;
  /** The lowest planned height after the climb. */
  lowest?: number;
  held?: HeldShowHeight;
}): ShowHeightEvaluation | undefined {
  // without an origin the frame is mean sea level itself
  const originAmsl = survey.originAmsl ?? 0;
  const measured = pads.flatMap((planned) => {
    const reading = readings[planned.uavId];
    return reading === undefined || reading.missing !== undefined
      ? []
      : [
          {
            planned,
            height: reading.amsl - originAmsl,
            raised: reading.amsl - originAmsl - planned.pad,
          },
        ];
  });
  const middle = median(measured.map(({ raised }) => raised));
  if (middle === undefined || survey.planar) {
    return undefined;
  }

  const { floor } = survey;
  // a height that is set stays, wherever the drones stand
  const halves = held === undefined ? twoHalves(measured) : undefined;
  const offsetFrom = (zero: number) =>
    nearestToZero(
      (halves ?? [{ raised: middle }]).map(({ raised }) => raised - zero)
    );
  const measuredStage =
    held === undefined && floor !== undefined && stageHeight === undefined
      ? clamp(
          Math.round(offsetFrom(floor + TAG_HEIGHT_M) * 100) / 100,
          0,
          MAX_STAGE_HEIGHT_M
        )
      : undefined;
  const stage =
    held === undefined ? (stageHeight ?? measuredStage ?? 0) : held.stageHeight;
  const showZero = roundMm(
    held !== undefined
      ? held.amslReference - originAmsl
      : floor === undefined
        ? middle
        : floor + (stage ?? 0) + TAG_HEIGHT_M
  );
  const commonOffset =
    held?.commonOffset ??
    (floor === undefined ? 0 : roundMm(offsetFrom(showZero)));
  const drones = measured
    .map(({ planned, height }) =>
      droneHeight(planned, height, { showZero, commonOffset })
    )
    .sort((a, b) => Math.abs(b.error) - Math.abs(a.error) || a.slot - b.slot)
    .sort((a, b) => Number(b.outside) - Number(a.outside));
  const groups = heightGroups(pads).map((group) => ({
    ...group,
    offset: median(
      drones
        .filter(({ uavId }) => group.uavIds.includes(uavId))
        .map(({ offset }) => offset)
    ),
  }));

  return {
    showZero,
    amslReference: roundMm(originAmsl + showZero),
    commonOffset,
    ...(floor === undefined
      ? {}
      : { floor: roundMm(floor), stageHeight: stage }),
    drones,
    unread: pads.flatMap((planned) => {
      const reading = readings[planned.uavId];
      // assigned since the heights were read
      const missing = reading === undefined ? 'noHeight' : reading.missing;
      return missing === undefined ? [] : [{ ...planned, missing }];
    }),
    groups,
    notices: mostSeriousFirst([
      ...(held === undefined
        ? readingNotices(drones, pads.length, floor, halves)
        : []),
      ...[
        ...noticesOf(survey, commonOffset, measuredStage, groups, lowest),
        ...groupSpreadNotices(groups, drones),
      ].filter(
        ({ kind }) =>
          halves === undefined || !SAME_AS_TWO_HEIGHTS.includes(kind)
      ),
    ]),
  };
}
