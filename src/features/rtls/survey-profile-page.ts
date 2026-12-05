/**
 * @file What the survey page of a cell shows of the profile loaded into it:
 * which planned slots and which online anchors do not match, where each
 * planned anchor is in the frame the plan draws, the initiators and skipped
 * pairs it names, and the held fit against it.
 */

import { type RtlsSurveyFitBasis } from './survey-frame';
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
import { type RtlsSurveyAnchor, type RtlsSurveySketch } from './survey-sketch';

export type RtlsSurveyProfilePage = {
  profile: RtlsSurveyProfile;
  /** Planned slots that no online anchor of the cell is in. */
  missingSlots: number[];
  /** Online anchors of the cell in no planned slot. */
  unlisted: string[];
  /**
   * Where each anchor in a planned slot is planned, by ID: in the frame of
   * the held fit, else in the frame of the sketch, so that the plan draws it
   * as it draws the fit.
   */
  planned: Record<string, PlannedPoint>;
  /** The anchors the profile names as initiators. */
  initiators: string[];
  /** The profile's skipped pairs, by anchor ID. */
  skipPairs: Array<[string, string]>;
  /** The held fit against the plan; with a fit of at least three of them. */
  comparison?: RtlsSurveyComparison;
};

type FrameSlots = { origin?: number; xAxis?: number };

/** The slots of the frame anchors of a held fit; the preset is A0 and A1. */
const fitFrameSlots = (
  basis: RtlsSurveyFitBasis | undefined,
  slotOf: ReadonlyMap<string, number>
): FrameSlots | undefined =>
  basis === undefined
    ? undefined
    : 'preset' in basis.frame
      ? { origin: 0, xAxis: 1 }
      : {
          origin: slotOf.get(String(basis.frame.origin)),
          xAxis: slotOf.get(String(basis.frame.xAxis)),
        };

const sketchFrameSlots = (
  sketch: RtlsSurveySketch,
  slotOf: ReadonlyMap<string, number>
): FrameSlots => ({
  origin: slotOf.get(sketch.origin ?? ''),
  xAxis: slotOf.get(sketch.xAxis ?? ''),
});

/** The planned positions by slot in the given frame, else in the profile's. */
const plannedIn = (
  profile: RtlsSurveyProfile,
  { origin, xAxis }: FrameSlots
): Record<number, PlannedPoint> | undefined =>
  (origin === undefined || xAxis === undefined
    ? undefined
    : plannedInFrame(profile, origin, xAxis)) ??
  plannedInFrame(profile, profile.frame.origin, profile.frame.xAxis);

/** Each anchor's slot, by ID; the online ones and the measured ones. */
const slotsOf = (anchors: readonly RtlsSurveyAnchor[]): Map<string, number> =>
  new Map(
    anchors.flatMap(({ id, slot }) =>
      slot === undefined ? [] : [[id, slot] as const]
    )
  );

/**
 * The profile part of a cell's page; `undefined` unless the loaded profile
 * is the cell's.
 */
export function surveyProfilePage(
  loaded: RtlsSurveyLoadedProfile | undefined,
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
  const frame =
    (fit === undefined ? undefined : fitFrameSlots(fitBasis, slotOf)) ??
    sketchFrameSlots(sketch, slotOf);
  const bySlot = plannedIn(profile, frame) ?? {};

  const planned: Record<string, PlannedPoint> = {};
  for (const [id, slot] of slotOf) {
    if (slot in bySlot) {
      planned[id] = bySlot[slot];
    }
  }
  const comparison =
    fit === undefined
      ? undefined
      : compareWithPlan(fit.anchors, bySlot, slotOf);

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
    skipPairs: (profile.skipPairs ?? []).flatMap(([a, b]) => {
      const first = idOf.get(a);
      const second = idOf.get(b);
      return first === undefined || second === undefined
        ? []
        : [[first, second] as [string, string]];
    }),
    ...(comparison === undefined ? {} : { comparison }),
  };
}
