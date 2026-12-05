/**
 * @file What the survey page of a cell shows of the profile loaded into it:
 * which planned slots and which online anchors do not match, where each
 * planned anchor is in the frame the plan draws, the initiators and skipped
 * pairs it names, and the held fit against it.
 */

import {
  type FrameTransform,
  frameAnchorsOf,
  heldFitTransform,
  type RtlsSurveyRememberedFit,
} from './survey-frame';
import {
  compareWithPlan,
  type RtlsSurveyComparison,
} from './survey-profile-compare';
import {
  plannedInFrame,
  type PlannedPoint,
  type RtlsSurveyProfile,
} from './survey-profile';
import { type RtlsSurveyLoadedProfile } from './survey-profile-storage';
import { type RtlsSurveyPage } from './survey-page';
import { type RtlsSurveyAnchor } from './survey-sketch';

export type RtlsSurveyProfilePage = {
  profile: RtlsSurveyProfile;
  /** Planned slots that no online anchor of the cell is in. */
  missingSlots: number[];
  /** Online anchors of the cell in no planned slot. */
  unlisted: string[];
  /**
   * Where each anchor in a planned slot is planned, by ID: in the frame of
   * the held fit, else in the frame of the sketch, so that the plan draws it
   * as it draws the fit. None while that frame hangs on an anchor the
   * profile does not plan.
   */
  planned: Record<string, PlannedPoint>;
  /** The anchors the profile names as initiators. */
  initiators: string[];
  /** The profile's skipped pairs, by anchor ID. */
  skipPairs: Array<[string, string]>;
  /** The held fit against the plan; with a fit of at least three of them. */
  comparison?: RtlsSurveyComparison;
  /** How the plan view draws the frame of the held fit (`heldFitTransform`). */
  planTransform: FrameTransform;
};

/** Each anchor's slot, by ID; the online ones and the measured ones. */
const slotsOf = (anchors: readonly RtlsSurveyAnchor[]): Map<string, number> =>
  new Map(
    anchors.flatMap(({ id, slot }) =>
      slot === undefined ? [] : [[id, slot] as const]
    )
  );

/** The anchors of the profile's slots, by system ID, as pairs. */
const idPairs = (
  pairs: ReadonlyArray<[number, number]>,
  idOf: ReadonlyMap<number, string>
): Array<[string, string]> =>
  pairs.flatMap(([a, b]) => {
    const first = idOf.get(a);
    const second = idOf.get(b);
    return first === undefined || second === undefined
      ? []
      : [[first, second] as [string, string]];
  });

/**
 * The profile part of a cell's page; `undefined` unless the loaded profile
 * is the cell's. `remembered` is the request this client last had accepted,
 * for how the plan draws the held fit.
 */
export function surveyProfilePage(
  loaded: RtlsSurveyLoadedProfile | undefined,
  remembered: RtlsSurveyRememberedFit | undefined,
  page: RtlsSurveyPage,
  cell: string
): RtlsSurveyProfilePage | undefined {
  if (loaded?.cell !== cell) {
    return undefined;
  }
  const { profile } = loaded;
  const { anchors, fitBasis, measured, sketch, survey } = page;
  const slotOf = slotsOf([...measured, ...anchors]);
  const idOf = new Map([...slotOf.entries()].map(([id, slot]) => [slot, id]));
  const listed = new Set(profile.anchors.map(({ slot }) => slot));
  const fit = survey?.fit;

  // the frame the plan draws: the held fit's, else the sketch's
  const { origin, xAxis } =
    fit !== undefined && fitBasis !== undefined
      ? frameAnchorsOf(fitBasis.frame, measured)
      : sketch;
  const originSlot = slotOf.get(origin ?? '');
  const xAxisSlot = slotOf.get(xAxis ?? '');
  const framed =
    originSlot === undefined || xAxisSlot === undefined
      ? undefined
      : plannedInFrame(profile, originSlot, xAxisSlot);

  const planned: Record<string, PlannedPoint> = {};
  for (const [id, slot] of slotOf) {
    if (framed !== undefined && slot in framed) {
      planned[id] = framed[slot];
    }
  }
  // the shape is the same in any frame: the profile's own serves for it
  const shapePlan =
    framed ??
    plannedInFrame(profile, profile.frame.origin, profile.frame.xAxis) ??
    {};
  const comparison =
    fit === undefined
      ? undefined
      : compareWithPlan(fit.anchors, shapePlan, slotOf, framed !== undefined);

  return {
    profile,
    missingSlots: [...listed].filter(
      (slot) => !anchors.some((anchor) => anchor.slot === slot)
    ),
    unlisted: anchors
      .filter(({ slot }) => slot === undefined || !listed.has(slot))
      .map(({ id }) => id),
    planned,
    initiators: profile.anchors.flatMap(({ slot, initiator }) => {
      const id = idOf.get(slot);
      return initiator === true && id !== undefined ? [id] : [];
    }),
    skipPairs: idPairs(profile.skipPairs ?? [], idOf),
    ...(comparison === undefined ? {} : { comparison }),
    planTransform: heldFitTransform({
      sketch,
      group: measured,
      echo: survey?.basis,
      remembered,
      committed: survey?.state === 'committed',
    }),
  };
}
