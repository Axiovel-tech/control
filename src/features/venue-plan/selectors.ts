/**
 * @file The reference pairs of the venue plan and the fit they give.
 *
 * Two sets of pairs can lay the plan over the cell: the surveyed anchors at
 * the spots the survey profile planned for them, and the reference points
 * the operator measured with the drones or typed. The operator picks one;
 * the two are never fitted together, and the panel never switches by itself.
 */

import { createSelector } from '@reduxjs/toolkit';

import {
  getLoadedSurveyProfile,
  getPlannedSurveyAnchors,
} from '~/features/rtls/survey-profile-selectors';
import type { RootState } from '~/store/reducers';

import { fitRegistration, residualOf } from './registration';
import type {
  CellPoint,
  PlanPoint,
  ReferencePair,
  RegistrationFit,
} from './types';

export type VenuePlanPairSource = 'anchor' | 'drones' | 'typed';

export type VenuePlanPair = ReferencePair & {
  key: string;
  source: VenuePlanPairSource;
  /** Anchor name or reference label; absent for an unnamed typed point. */
  label?: string;
  /** Set on the operator's reference points, which can be removed. */
  referenceId?: string;
};

export type VenuePlanPairWithResidual = VenuePlanPair & {
  /** Metres under the current fit; absent while there is no fit. */
  residual?: number;
  /** Whether the pair belongs to the set the fit is made from. */
  inFit: boolean;
};

export type VenuePlanNoFitReason =
  | 'noPlan'
  | 'noProfile'
  | 'notSurveyed'
  | 'noPoints'
  | 'noNorth';

export type VenuePlanFitState =
  | { fit?: undefined; reason: VenuePlanNoFitReason }
  | {
      reason?: undefined;
      fit: RegistrationFit;
      pairCount: number;
      worst: { label?: string; plan: PlanPoint; residual: number };
      /** Fitted cell north from the plan's declared one, clockwise, degrees. */
      turnDegrees: number;
    };

export const getVenuePlan = (state: RootState) => state.venuePlan.plan;

export const getVenuePlanFitSource = (state: RootState) =>
  state.venuePlan.fitFrom;

export const getVenuePlanReferences = (state: RootState) =>
  state.venuePlan.references;

export const getVenuePlanLocated = (state: RootState) =>
  state.venuePlan.located;

/**
 * The planned anchors that the survey has placed, each matched to the
 * surveyed anchor in its slot; undefined while no profile is loaded.
 */
export const getVenuePlanAnchorPairs = createSelector(
  getPlannedSurveyAnchors,
  (state: RootState) => state.rtls.anchors,
  (planned, anchors): VenuePlanPair[] | undefined =>
    planned?.flatMap(({ slot, name, plan }) => {
      const ned = anchors.find(({ index }) => index === slot)?.ned;
      return ned?.north === undefined || ned.east === undefined
        ? []
        : [
            {
              key: `anchor-${slot}`,
              source: 'anchor' as const,
              label: name ?? `A${slot}`,
              plan,
              cell: { north: ned.north, east: ned.east },
            },
          ];
    })
);

/**
 * The operator's reference points; one taken at a pillar follows the
 * pillar's drawn centre when the plan is edited.
 */
export const getVenuePlanReferencePairs = createSelector(
  getVenuePlan,
  getVenuePlanReferences,
  (plan, references): VenuePlanPair[] =>
    references.map(({ id, pillarId, label, plan: point, cell, source }) => ({
      key: id,
      referenceId: id,
      source,
      label: label ?? pillarId,
      plan:
        plan?.pillars.find((pillar) => pillar.id === pillarId)?.center ?? point,
      cell,
    }))
);

/** Where the operator's reference points lie in the cell, for the map. */
export const getVenuePlanReferenceCells = createSelector(
  getVenuePlanReferences,
  (references): CellPoint[] => references.map(({ cell }) => cell)
);

const turnDegrees = (declared: PlanPoint, fitted: PlanPoint): number => {
  const counterClockwise = Math.atan2(
    declared[0] * fitted[1] - declared[1] * fitted[0],
    declared[0] * fitted[0] + declared[1] * fitted[1]
  );
  return (-counterClockwise * 180) / Math.PI;
};

const noPairsReason = (
  fitFrom: 'anchors' | 'points',
  profileLoaded: boolean
): VenuePlanNoFitReason => {
  if (fitFrom === 'points') {
    return 'noPoints';
  }

  return profileLoaded ? 'notSurveyed' : 'noProfile';
};

export const getVenuePlanFit = createSelector(
  getVenuePlan,
  getVenuePlanFitSource,
  getVenuePlanAnchorPairs,
  getVenuePlanReferencePairs,
  (plan, fitFrom, anchorPairs, referencePairs): VenuePlanFitState => {
    if (plan === undefined) {
      return { reason: 'noPlan' };
    }

    const pairs = fitFrom === 'anchors' ? (anchorPairs ?? []) : referencePairs;
    if (pairs.length === 0) {
      return { reason: noPairsReason(fitFrom, anchorPairs !== undefined) };
    }

    const fit = fitRegistration(pairs, plan.cellNorth);
    if (fit === undefined) {
      return { reason: 'noNorth' };
    }

    const worstIndex = fit.residuals.indexOf(Math.max(...fit.residuals));
    return {
      fit,
      pairCount: pairs.length,
      worst: {
        label: pairs[worstIndex].label,
        plan: pairs[worstIndex].plan,
        residual: fit.residuals[worstIndex],
      },
      turnDegrees: turnDegrees(plan.cellNorth, fit.registration.north),
    };
  }
);

export const getVenuePlanRegistration = createSelector(
  getVenuePlanFit,
  ({ fit }) => fit?.registration
);

/** Every pair, anchors first, with its residual under the current fit. */
export const getVenuePlanPairs = createSelector(
  getVenuePlanAnchorPairs,
  getVenuePlanReferencePairs,
  getVenuePlanRegistration,
  getVenuePlanFitSource,
  (
    anchorPairs,
    referencePairs,
    registration,
    fitFrom
  ): VenuePlanPairWithResidual[] =>
    [...(anchorPairs ?? []), ...referencePairs].map((pair) => ({
      ...pair,
      residual:
        registration === undefined ? undefined : residualOf(registration, pair),
      inFit: (pair.source === 'anchor') === (fitFrom === 'anchors'),
    }))
);

/** The profile and the plan name different venues; only ever a warning. */
export const getVenuePlanProfileMismatch = createSelector(
  getLoadedSurveyProfile,
  getVenuePlan,
  (profile, plan) =>
    profile !== undefined && plan !== undefined && profile.venue !== plan.id
      ? { profile: profile.name, profileVenue: profile.venue, plan: plan.id }
      : undefined
);
