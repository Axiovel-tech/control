import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '~/store/reducers';

import { fitRegistration } from './registration';
import type { VenueMatch } from './slice';
import type { VenuePlan } from './types';

export const getVenuePlan = (state: RootState) => state.venuePlan.plan;
export const getAlignment = (state: RootState) => state.venuePlan.alignment;

// Only measured coordinates identify this frame. Sketch edits, signal loss
// on an individual radio and a different order of reports do not move it.
export const getSurveyedAnchors = createSelector(
  (state: RootState) => state.rtls.anchors,
  (anchors) =>
    anchors
      .flatMap(({ id, index, surveyId, ned }) =>
        ned?.north === undefined || ned.east === undefined
          ? []
          : [
              {
                id,
                index,
                surveyId,
                north: ned.north,
                east: ned.east,
                down: ned.down,
              },
            ]
      )
      .sort((a, b) => a.id.localeCompare(b.id))
);

export const getSurveyKey = createSelector(getSurveyedAnchors, (anchors) =>
  JSON.stringify(anchors)
);

export const getNeedsReview = createSelector(
  getAlignment,
  getSurveyKey,
  (alignment, survey) => alignment !== undefined && alignment.survey !== survey
);

export const fitMatches = (plan: VenuePlan, matches: VenueMatch[]) => {
  const pairs = matches.filter((match) => !match.check);
  // Only a single point can be explicitly aligned by a known heading.
  // Never substitute that heading for a degenerate multi-point fit.
  return fitRegistration(pairs, pairs.length === 1 ? plan.cellNorth : [0, 0]);
};

export const getVenuePlanFit = createSelector(
  getVenuePlan,
  getAlignment,
  getNeedsReview,
  (plan, alignment, stale) =>
    plan && alignment && !stale
      ? fitMatches(plan, alignment.matches)
      : undefined
);
export const getVenuePlanRegistration = createSelector(
  getVenuePlanFit,
  (fit) => fit?.registration
);
export const getVenuePlanReferenceCells = createSelector(
  getAlignment,
  (alignment) =>
    alignment?.matches
      .filter((match) => !match.check)
      .map((match) => match.cell) ?? []
);
