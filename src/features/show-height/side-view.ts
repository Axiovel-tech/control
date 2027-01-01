/**
 * @file The side view of the show height dialog: the hall floor, the planned
 * stage, the planned pads by height group and every drone where it stands.
 * Heights are to scale; across, the drones stand side by side in slot order.
 */

import { MAX_PAD_OFFSET_M, PAD_CHECK_M, PAD_MARGIN_M } from './constants';
import {
  type DroneHeight,
  heightGroups,
  type PlannedPad,
  type ShowHeightEvaluation,
} from './evaluate';

export type SideViewDrone = {
  uavId: string;
  x: number;
  /** Where its feet are; on its planned pad while nothing was read. */
  height: number;
  state: 'inside' | 'check' | 'outside' | 'unread';
  /**
   * How far from where it should stand, or from its plan when only that is too
   * far; absent without a reading.
   */
  error?: number;
};

type Band = { from: number; to: number };

export type SideViewGroup = {
  pad: number;
  left: number;
  right: number;
  /** The planned level of its pads. */
  planned: number;
  /** Where its drones take off from. */
  allowed?: Band;
  /** Where nobody has to check them. */
  onPad?: Band;
  /** How far its drones stand from their plan, when all are inside. */
  offset?: number;
  drones: SideViewDrone[];
};

/** Heights in metres above `floor`, or above the show's 0 without one. */
export type SideView = {
  hasFloor: boolean;
  stage: number;
  bottom: number;
  top: number;
  ticks: number[];
  /** The width each drone has, across. */
  pitch: number;
  groups: SideViewGroup[];
};

/** Less than this is not worth a taller picture, metres. */
const MIN_SPAN_M = 0.8;
const MAX_TICKS = 6;
const TICK_STEPS_M = [0.1, 0.2, 0.5, 1, 2, 5];

/** Across: the room between two groups, and the least a group's label needs. */
const GROUP_SPACE = 16;
const MIN_GROUP_WIDTH = 72;

const ticksBetween = (bottom: number, top: number): number[] => {
  const step =
    TICK_STEPS_M.find((size) => (top - bottom) / size <= MAX_TICKS) ?? 10;
  const first = Math.ceil(bottom / step - 1e-6);
  const last = Math.floor(top / step + 1e-6);
  return Array.from(
    { length: last - first + 1 },
    (_, index) => (first + index) * step
  );
};

/** The width of each group: by its drones, but enough for its label. */
const groupWidths = (counts: readonly number[], width: number): number[] => {
  const room = width - GROUP_SPACE * (counts.length - 1);
  const total = counts.reduce((a, b) => a + b, 0);
  const small = counts.map((count) => (room * count) / total < MIN_GROUP_WIDTH);
  const left = room - MIN_GROUP_WIDTH * small.filter(Boolean).length;
  const others = counts.reduce(
    (sum, count, index) => sum + (small[index] ? 0 : count),
    0
  );
  return counts.map((count, index) =>
    small[index] ? MIN_GROUP_WIDTH : (left * count) / others
  );
};

/**
 * The heights up to `margin` from where the drones of a group should stand, but
 * never farther from their plan than they take off from.
 */
const bandAround = (
  planned: number,
  commonOffset: number,
  margin: number
): Band => ({
  from: planned + Math.max(commonOffset - margin, -MAX_PAD_OFFSET_M),
  to: planned + Math.min(commonOffset + margin, MAX_PAD_OFFSET_M),
});

const stateOf = ({
  outside,
  toCheck,
}: DroneHeight): Exclude<SideViewDrone['state'], 'unread'> =>
  outside ? 'outside' : toCheck ? 'check' : 'inside';

export function sideView(
  pads: readonly PlannedPad[],
  evaluation: ShowHeightEvaluation | undefined,
  /** The stage above the hall floor; `undefined` when that is unknown. */
  stageHeight: number | undefined,
  width: number
): SideView {
  const hasFloor = stageHeight !== undefined;
  const stage = stageHeight ?? 0;
  const measured = new Map(
    evaluation?.drones.map((drone) => [drone.uavId, drone])
  );
  const planned = evaluation?.groups ?? heightGroups(pads);
  const widths = groupWidths(
    planned.map(({ uavIds }) => uavIds.length),
    width
  );

  let left = 0;
  const groups = planned.map(({ pad, offset, uavIds }, index) => {
    const right = left + widths[index];
    const level = stage + pad;
    const drones = uavIds.map((uavId, position): SideViewDrone => {
      const x = left + (widths[index] * (position + 0.5)) / uavIds.length;
      const drone = measured.get(uavId);
      return drone === undefined
        ? { uavId, x, height: level, state: 'unread' }
        : {
            uavId,
            x,
            height: stage + drone.pad + drone.offset,
            state: stateOf(drone),
            error:
              drone.outside && Math.abs(drone.error) <= PAD_MARGIN_M
                ? drone.offset
                : drone.error,
          };
    });
    const group: SideViewGroup = {
      pad,
      left,
      right,
      planned: level,
      ...(evaluation === undefined
        ? {}
        : {
            allowed: bandAround(level, evaluation.commonOffset, PAD_MARGIN_M),
            onPad: bandAround(level, evaluation.commonOffset, PAD_CHECK_M),
          }),
      offset: drones.every(({ state }) => state === 'inside')
        ? offset
        : undefined,
      drones,
    };
    left = right + GROUP_SPACE;
    return group;
  });

  const heights = [
    0,
    stage,
    ...groups.flatMap(({ allowed, drones, planned }) => [
      planned,
      ...(allowed === undefined ? [] : [allowed.from, allowed.to]),
      ...drones.map(({ height }) => height),
    ]),
  ];
  const bottom = Math.min(...heights);
  const top = Math.max(...heights, bottom + MIN_SPAN_M);
  return {
    hasFloor,
    stage,
    bottom,
    top,
    ticks: ticksBetween(bottom, top),
    pitch: Math.min(
      ...groups.map(
        ({ drones, ...group }) => (group.right - group.left) / drones.length
      )
    ),
    groups,
  };
}
