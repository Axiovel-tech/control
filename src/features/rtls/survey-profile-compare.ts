/**
 * @file A fit against the profile it was planned by: how far each anchor
 * stands from its planned spot in the frame of the fit, and how far the
 * measured cell is from the planned shape wherever the frame lies. An anchor
 * put in another anchor's place shows as a pair that looks swapped; one put
 * somewhere else entirely as misplaced. Both are told from the distances
 * between the anchors, which no frame changes: an anchor put in the place
 * of a frame anchor gives a fit mirrored against the plan.
 */

import { type PlannedPoint } from './survey-profile';

/** Up to this far from its planned spot an anchor is where planned, metres. */
export const PLANNED_OK_M = 0.3;

/** Past this an anchor is not where planned, metres; in between, a notice. */
export const PLANNED_ALARM_M = 1.0;

export type RtlsSurveyPlanLevel = 'ok' | 'notice' | 'alarm';

export const planLevel = (distanceM: number): RtlsSurveyPlanLevel =>
  distanceM <= PLANNED_OK_M
    ? 'ok'
    : distanceM <= PLANNED_ALARM_M
      ? 'notice'
      : 'alarm';

/** How far an anchor stands from its planned spot, in the frame of the fit. */
export type RtlsSurveyPlanOffset = {
  /** Fitted minus planned, horizontally. */
  dx: number;
  dy: number;
  horizontalM: number;
  /** How much higher than planned it stands; negative when lower. */
  heightM: number;
  /** The whole distance from its planned spot. */
  offsetM: number;
};

/** One anchor that is both fitted and planned. */
export type RtlsSurveyPlannedAnchor = {
  id: string;
  slot: number;
  /**
   * Its offset; absent when the frame of the fit hangs on an anchor the
   * profile does not plan, which the plan cannot be expressed in.
   */
  offset?: RtlsSurveyPlanOffset;
  /** Its distance from the planned shape laid best over the measured one. */
  shapeM: number;
  /**
   * Of the offset, else of the distance from the planned shape; an anchor
   * that looks swapped is at alarm.
   */
  level: RtlsSurveyPlanLevel;
};

export type RtlsSurveyComparison = {
  /** In slot order. */
  anchors: RtlsSurveyPlannedAnchor[];
  /** The measured cell against the planned shape, whatever the frame. */
  shape: {
    rmsM: number;
    worstM: number;
    /** The anchor farthest from the planned shape. */
    worst: string;
    level: RtlsSurveyPlanLevel;
  };
  /** Two anchors that each stand where the other was planned. */
  swapped?: [string, string];
  /** Anchors far from the planned shape, when no swap explains it. */
  misplaced: string[];
};

/** The fewest anchors a shape is compared with. */
const MIN_ANCHORS = 3;

const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const centred = (points: readonly PlannedPoint[]): PlannedPoint[] => {
  const x = mean(points.map((p) => p.x));
  const y = mean(points.map((p) => p.y));
  const z = mean(points.map((p) => p.z));
  return points.map((p) => ({ x: p.x - x, y: p.y - y, z: p.z - z }));
};

/**
 * How far each measured point is from its planned one once the measured
 * points are laid best over the planned ones by a turn about the vertical
 * and a shift: no mirror and no scale, as the anchors cannot be either.
 */
export function shapeResiduals(
  measured: readonly PlannedPoint[],
  planned: readonly PlannedPoint[]
): number[] {
  const m = centred(measured);
  const p = centred(planned);
  let dot = 0;
  let cross = 0;
  for (const [index, a] of m.entries()) {
    const b = p[index];
    dot += a.x * b.x + a.y * b.y;
    cross += a.x * b.y - a.y * b.x;
  }
  const angle = Math.atan2(cross, dot);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return m.map((a, index) => {
    const b = p[index];
    return Math.hypot(
      a.x * cos - a.y * sin - b.x,
      a.x * sin + a.y * cos - b.y,
      a.z - b.z
    );
  });
}

const rms = (values: readonly number[]): number =>
  Math.sqrt(mean(values.map((value) => value * value)));

const distance = (a: PlannedPoint, b: PlannedPoint): number =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** How far each measured distance between two anchors is from the planned one. */
function distanceErrors(
  measured: readonly PlannedPoint[],
  planned: readonly PlannedPoint[]
): number[] {
  const errors: number[] = [];
  for (let i = 0; i < measured.length; i++) {
    for (let j = i + 1; j < measured.length; j++) {
      errors.push(
        Math.abs(
          distance(measured[i], measured[j]) - distance(planned[i], planned[j])
        )
      );
    }
  }
  return errors;
}

/**
 * The exchange of two planned points that matches the measured distances
 * best, when it more than halves their rms error: indices into the points.
 */
function likelySwap(
  measured: readonly PlannedPoint[],
  planned: readonly PlannedPoint[],
  unswapped: number
): [number, number] | undefined {
  let best: { pair: [number, number]; score: number } | undefined;
  for (let i = 0; i < planned.length; i++) {
    for (let j = i + 1; j < planned.length; j++) {
      const exchanged = [...planned];
      exchanged[i] = planned[j];
      exchanged[j] = planned[i];
      const score = rms(distanceErrors(measured, exchanged));
      if (best === undefined || score < best.score) {
        best = { pair: [i, j], score };
      }
    }
  }
  return best !== undefined && best.score < unswapped / 2
    ? best.pair
    : undefined;
}

const offsetOf = (
  fit: PlannedPoint,
  plan: PlannedPoint
): RtlsSurveyPlanOffset => {
  const dx = fit.x - plan.x;
  const dy = fit.y - plan.y;
  const heightM = plan.z - fit.z;
  return {
    dx,
    dy,
    horizontalM: Math.hypot(dx, dy),
    heightM,
    offsetM: Math.hypot(dx, dy, heightM),
  };
};

/**
 * What the alarm says: two anchors that look swapped, else those far from
 * the planned shape. Nothing while every measured distance between two
 * anchors is within the alarm bound of the planned one.
 */
function alarmOf(
  measured: readonly PlannedPoint[],
  planned: readonly PlannedPoint[],
  residuals: readonly number[]
): { swap?: [number, number]; misplaced: number[] } {
  const errors = distanceErrors(measured, planned);
  if (Math.max(...errors) <= PLANNED_ALARM_M) {
    return { misplaced: [] };
  }
  const swap = likelySwap(measured, planned, rms(errors));
  return swap === undefined
    ? {
        misplaced: residuals.flatMap((residual, index) =>
          residual > PLANNED_ALARM_M ? [index] : []
        ),
      }
    : { swap, misplaced: [] };
}

/** The mirror images of a fit: as is, in y, in z, in both. */
const MIRRORS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

/**
 * The distances from the planned shape of the cell once the swap of `i` and
 * `j` is accepted: against the planned points with the two exchanged, and
 * of the fit or its mirror image, whichever fits best. A swap that involves
 * a frame anchor or the anchor above another one mirrors the fit.
 */
function residualsAfterSwap(
  measured: readonly PlannedPoint[],
  planned: readonly PlannedPoint[],
  [i, j]: readonly [number, number]
): number[] {
  const exchanged = [...planned];
  exchanged[i] = planned[j];
  exchanged[j] = planned[i];
  return MIRRORS.map(([y, z]) =>
    shapeResiduals(
      measured.map((point) => ({ x: point.x, y: y * point.y, z: z * point.z })),
      exchanged
    )
  ).reduce((best, next) => (rms(next) < rms(best) ? next : best));
}

/**
 * Compares a fit with its plan. `fitted` are the fitted positions by anchor
 * ID and `planned` the planned ones by slot; `slotOf` names each anchor's
 * slot. `framed`: the planned positions are in the frame of the fit
 * (`plannedInFrame` with the fit's frame anchors), so each anchor's offset
 * from its spot means something. Only anchors both fitted and planned take
 * part; `undefined` with fewer than three of them.
 *
 * With two anchors that look swapped, what is shown is the cell once that
 * swap is accepted: the shape against the exchanged plan, the two anchors
 * at alarm, and no offsets, since the frame of such a fit hangs on the wrong
 * anchors.
 */
export function compareWithPlan(
  fitted: Readonly<Record<string, PlannedPoint>>,
  planned: Readonly<Record<number, PlannedPoint>>,
  slotOf: ReadonlyMap<string, number>,
  framed: boolean
): RtlsSurveyComparison | undefined {
  const pairs = [...slotOf.entries()]
    .filter(([id, slot]) => id in fitted && slot in planned)
    .sort((a, b) => a[1] - b[1])
    .map(([id, slot]) => ({ id, slot, fit: fitted[id], plan: planned[slot] }));
  if (pairs.length < MIN_ANCHORS) {
    return undefined;
  }
  const measuredPoints = pairs.map(({ fit }) => fit);
  const plannedPoints = pairs.map(({ plan }) => plan);
  const asFitted = shapeResiduals(measuredPoints, plannedPoints);
  const { swap, misplaced } = alarmOf(measuredPoints, plannedPoints, asFitted);
  const residuals =
    swap === undefined
      ? asFitted
      : residualsAfterSwap(measuredPoints, plannedPoints, swap);
  const worstIndex = residuals.indexOf(Math.max(...residuals));
  const worstM = residuals[worstIndex];

  return {
    anchors: pairs.map(({ id, slot, fit, plan }, index) => {
      const offset =
        framed && swap === undefined ? offsetOf(fit, plan) : undefined;
      return {
        id,
        slot,
        ...(offset === undefined ? {} : { offset }),
        shapeM: residuals[index],
        level: swap?.includes(index)
          ? 'alarm'
          : planLevel(offset?.offsetM ?? residuals[index]),
      };
    }),
    shape: {
      rmsM: rms(residuals),
      worstM,
      worst: pairs[worstIndex].id,
      level: planLevel(worstM),
    },
    ...(swap === undefined
      ? {}
      : { swapped: [pairs[swap[0]].id, pairs[swap[1]].id] }),
    misplaced: misplaced.map((index) => pairs[index].id),
  };
}

/**
 * A different upper anchor over the same base is easy to miss in the arrows.
 * Compare vertical pairs in each layout's own XY coordinates, independent of
 * where the cell stands. Only describe unambiguous stacks of two. This is a
 * visual hint, never a change to the fit, slot mapping or commit decision.
 */
export function changedVerticalPairs(
  planned: Readonly<Record<string, PlannedPoint>>,
  measured: Readonly<Record<string, PlannedPoint>>
): Array<{ base: string; expected: string; found: string }> {
  const upper = (
    points: Readonly<Record<string, PlannedPoint>>,
    base: string
  ) => {
    const low = points[base];
    if (!low) return undefined;
    const peers = Object.keys(points).filter(
      (id) =>
        id !== base &&
        Math.hypot(points[id].x - low.x, points[id].y - low.y) <= PLANNED_OK_M
    );
    if (peers.length !== 1) return undefined;
    const [id] = peers;
    return low.z - points[id].z > PLANNED_OK_M ? id : undefined;
  };
  return Object.keys(planned).flatMap((base) => {
    const expected = upper(planned, base);
    const found = upper(measured, base);
    return expected !== undefined && found !== undefined && expected !== found
      ? [{ base, expected, found }]
      : [];
  });
}
