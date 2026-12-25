import { createSelector } from '@reduxjs/toolkit';

import { getShowTitle } from '~/features/show/selectors';
import type { RootState } from '~/store/reducers';

import { fitRegistration, residualOf } from './registration';
import type { VenueMatch } from './slice';
import type { Registration, VenuePlan } from './types';

export const getVenuePlan = (state: RootState) => state.venuePlan.plan;
export const getAlignment = (state: RootState) => state.venuePlan.alignment;
export const getVenue = (state: RootState) => state.venuePlan.venue;

/** The stage that the loaded show stands on, the first one until chosen. */
export const getStage = createSelector(
  getVenue,
  (state: RootState) => state.venuePlan.stages,
  getShowTitle,
  (venue, chosen, show) =>
    venue?.stages.find(({ id }) => id === chosen?.[show]) ?? venue?.stages[0]
);

/** Whether the stage of the loaded show is a guess among several. */
export const isStageAssumed = createSelector(
  getVenue,
  (state: RootState) => state.venuePlan.stages,
  getShowTitle,
  (venue, chosen, show) =>
    venue !== undefined &&
    venue.stages.length > 1 &&
    !venue.stages.some(({ id }) => id === chosen?.[show])
);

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
/** Where the plan was last aligned, even if the survey has changed since. */
export const getLastRegistration = createSelector(
  getVenuePlan,
  getAlignment,
  (plan, alignment) =>
    plan && alignment
      ? fitMatches(plan, alignment.matches)?.registration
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

/**
 * The surveyed anchors paired with their places in the venue, by slot. A slot
 * that two cells report is left out, since nothing says which one is meant.
 */
export const getAnchorMatches = createSelector(
  getVenue,
  getSurveyedAnchors,
  (venue, surveyed): VenueMatch[] =>
    (venue?.anchors?.places ?? []).flatMap(({ slot, plan, height }) => {
      const [anchor, ...others] = surveyed.filter(
        ({ index }) => index === slot
      );
      if (anchor === undefined || others.length > 0) {
        return [];
      }

      const { north, east, down } = anchor;
      return [
        {
          plan,
          cell: { north, east },
          check: false,
          ...(down === undefined ? {} : { floor: height + down }),
        },
      ];
    })
);

const floorOf = (matches: VenueMatch[]): number | undefined => {
  const floors = matches.flatMap(({ floor }) => floor ?? []);
  return floors.length === 0
    ? undefined
    : floors.reduce((sum, floor) => sum + floor, 0) / floors.length;
};

/** Height of the cell's zero over the floor of the hall, where it is known. */
export const getCellFloor = createSelector(
  getAlignment,
  (alignment) => alignment && floorOf(alignment.matches)
);

/**
 * How far the anchor that fits worst is from its place in the venue, heights
 * included, metres.
 */
export const worstAnchorGap = (
  registration: Registration,
  matches: VenueMatch[]
): number => {
  const mean = floorOf(matches) ?? 0;
  return Math.max(
    0,
    ...matches.map((match) =>
      Math.hypot(residualOf(registration, match), (match.floor ?? mean) - mean)
    )
  );
};
