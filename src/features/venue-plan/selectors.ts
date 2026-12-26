import { createSelector } from '@reduxjs/toolkit';

import { getShowTitle } from '~/features/show/selectors';
import type { RootState } from '~/store/reducers';
import { createDeepResultSelector } from '~/utils/selectors';

import { checkAnchors, groupBySpot, meanFloor } from './anchor-check';
import { getVenueLayout } from './anchor-layout';
import { getCellFrameOnMap } from './cell-frame';
import { pillarOutline } from './geometry';
import { fitRegistration, planToCell } from './registration';
import type { AnchorMatch, VenueMatch } from './slice';
import type { PlanPoint, VenuePlan } from './types';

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
/** Outlines of the walls and pillars on the map, if the plan is aligned. */
export const getVenueOutlinesOnMap = createSelector(
  getVenuePlan,
  getVenuePlanRegistration,
  getCellFrameOnMap,
  (plan, registration, cell) => {
    if (!plan || !registration || !cell) {
      return undefined;
    }

    const toLonLat = (point: PlanPoint) => {
      const { north, east } = planToCell(registration, point);
      return cell.toLonLat([north, east]);
    };
    return [plan.walls, ...plan.pillars.map(pillarOutline)].map((outline) =>
      outline.map(toLonLat)
    );
  }
);
export const getVenuePlanReferenceCells = createSelector(
  getAlignment,
  (alignment) =>
    alignment?.matches
      .filter((match) => !match.check)
      .map((match) => match.cell) ?? []
);

/**
 * Where the anchors stand on the plan: as measured, else as planned. Two
 * measured spots place the venue better than any number of planned ones,
 * which then only check it.
 */
export const getAnchorPlaces = createSelector(getVenueLayout, (layout) => {
  const measured = layout?.measured ?? {};
  const places = (layout?.profile.anchors ?? []).map(
    ({ slot, plan, height }) => ({
      slot,
      plan: measured[slot] ?? plan,
      height,
    })
  );
  const isPlacedByMeasured =
    groupBySpot(places.filter(({ slot }) => slot in measured)).length > 1;
  return places.map((place) => ({
    ...place,
    check: isPlacedByMeasured && !(place.slot in measured),
  }));
});

/**
 * The surveyed anchors paired with their places in the venue, by slot. A slot
 * that two cells report is left out, since nothing says which one is meant.
 */
export const getAnchorMatches = createDeepResultSelector(
  getAnchorPlaces,
  getSurveyedAnchors,
  (places, surveyed): AnchorMatch[] =>
    places.flatMap(({ slot, plan, height, check }) => {
      const [anchor, ...others] = surveyed.filter(
        ({ index }) => index === slot
      );
      if (anchor === undefined || others.length > 0) {
        return [];
      }

      const { north, east, down } = anchor;
      return [
        {
          slot,
          plan,
          cell: { north, east },
          check,
          ...(down === undefined ? {} : { floor: height + down }),
        },
      ];
    })
);

/** Whether the anchors stand in their places, if enough of them tell. */
export const getAnchorCheck = createSelector(getAnchorMatches, checkAnchors);

/** The spots of the layout, each with its anchors. */
export const getTripods = createSelector(
  getVenueLayout,
  getAnchorCheck,
  (layout, check) =>
    groupBySpot(layout?.profile.anchors ?? []).map((anchors) => {
      const slots = anchors.map(({ slot }) => slot);
      return {
        slots,
        plan: anchors[0].plan,
        measured: layout?.measured?.[slots[0]],
        gap: check?.spots.find((spot) => spot.slots.includes(slots[0]))?.gap,
      };
    })
);

/** Height of the cell's zero over the floor of the hall, where it is known. */
export const getCellFloor = createSelector(
  getAlignment,
  (alignment) => alignment && meanFloor(alignment.matches)
);
