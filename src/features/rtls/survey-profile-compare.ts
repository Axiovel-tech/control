/**
 * @file A fit against the profile it was planned by: how far each anchor
 * stands from its planned spot in the frame of the fit, and how far the
 * measured cell is from the planned shape wherever the frame lies. An anchor
 * put in another anchor's place shows as a pair that looks swapped; one put
 * somewhere else entirely as misplaced.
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

/** One anchor that is both fitted and planned. */
export type RtlsSurveyPlannedAnchor = {
  id: string;
  slot: number;
  /** Planned and fitted, in the frame of the fit (z down), metres. */
  planned: PlannedPoint;
  fitted: PlannedPoint;
  /** Fitted minus planned, horizontally. */
  dx: number;
  dy: number;
  horizontalM: number;
  /** How much higher than planned it stands; negative when lower. */
  heightM: number;
  /** The whole distance from its planned spot. */
  offsetM: number;
  level: RtlsSurveyPlanLevel;
  /** Its distance from the planned shape laid best over the measured one. */
  shapeM: number;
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

/**
 * The exchange of two planned points that fits the measured shape best,
 * when it more than halves the shape's rms: indices into the points.
 */
function likelySwap(
  measured: readonly PlannedPoint[],
  planned: readonly PlannedPoint[],
  unswappedRms: number
): [number, number] | undefined {
  let best: { pair: [number, number]; rms: number } | undefined;
  for (let i = 0; i < planned.length; i++) {
    for (let j = i + 1; j < planned.length; j++) {
      const exchanged = [...planned];
      exchanged[i] = planned[j];
      exchanged[j] = planned[i];
      const value = rms(shapeResiduals(measured, exchanged));
      if (best === undefined || value < best.rms) {
        best = { pair: [i, j], rms: value };
      }
    }
  }
  return best !== undefined && best.rms < unswappedRms / 2
    ? best.pair
    : undefined;
}

/**
 * Compares a fit with its plan. `fitted` are the fitted positions by anchor
 * ID and `planned` the planned ones by slot, both in the frame of the fit
 * (`plannedInFrame` with the fit's frame anchors); `slotOf` names each
 * anchor's slot. Only anchors both fitted and planned take part; `undefined`
 * with fewer than three of them.
 */
export function compareWithPlan(
  fitted: Readonly<Record<string, PlannedPoint>>,
  planned: Readonly<Record<number, PlannedPoint>>,
  slotOf: ReadonlyMap<string, number>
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
  const residuals = shapeResiduals(measuredPoints, plannedPoints);
  const shapeRms = rms(residuals);
  const worstIndex = residuals.indexOf(Math.max(...residuals));
  const worstM = residuals[worstIndex];

  const swap =
    worstM > PLANNED_ALARM_M
      ? likelySwap(measuredPoints, plannedPoints, shapeRms)
      : undefined;

  return {
    anchors: pairs.map(({ id, slot, fit, plan }, index) => {
      const dx = fit.x - plan.x;
      const dy = fit.y - plan.y;
      const heightM = plan.z - fit.z;
      const offsetM = Math.hypot(dx, dy, heightM);
      return {
        id,
        slot,
        planned: plan,
        fitted: fit,
        dx,
        dy,
        horizontalM: Math.hypot(dx, dy),
        heightM,
        offsetM,
        level: planLevel(offsetM),
        shapeM: residuals[index],
      };
    }),
    shape: {
      rmsM: shapeRms,
      worstM,
      worst: pairs[worstIndex].id,
      level: planLevel(worstM),
    },
    ...(swap === undefined
      ? {}
      : { swapped: [pairs[swap[0]].id, pairs[swap[1]].id] }),
    misplaced:
      swap === undefined
        ? pairs
            .filter((_, index) => residuals[index] > PLANNED_ALARM_M)
            .map(({ id }) => id)
        : [],
  };
}
