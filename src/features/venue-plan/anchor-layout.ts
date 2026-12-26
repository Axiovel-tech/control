/**
 * @file The anchor layout, which the venue and the survey share: the survey
 * profile that is loaded, when it says where it stands in this venue.
 */

import { createSelector } from '@reduxjs/toolkit';

import type { RtlsSurveyProfile } from '~/features/rtls/survey-profile';
import { loadRtlsSurveyProfile } from '~/features/rtls/survey-profile-actions';
import { getLoadedSurveyProfile } from '~/features/rtls/survey-profile-selectors';
import { isSamePlaces } from '~/features/rtls/survey-profile-state';
import type { AppThunk, RootState } from '~/store/reducers';

import { clearAlignment } from './slice';

/**
 * The layout in use when it is one of this venue, so that its plan
 * coordinates are those of the drawing.
 */
export const getVenueLayout = createSelector(
  (state: RootState) => state.venuePlan.venue?.id,
  (state: RootState) => state.venuePlan.plan?.id,
  (state: RootState) => state.rtlsSurvey.profile,
  (venue, plan, loaded) => {
    const place = loaded?.profile.venue;
    return place !== undefined && (place === venue || place === plan)
      ? loaded
      : undefined;
  }
);

/**
 * Makes `layout` the one that the venue and the survey go by. An alignment
 * ends with another layout of the venue, never with the same places again.
 */
export const loadLayout =
  (layout: RtlsSurveyProfile): AppThunk =>
  (dispatch, getState) => {
    const old = getLoadedSurveyProfile(getState());
    dispatch(loadRtlsSurveyProfile(layout));
    if (getVenueLayout(getState()) && !isSamePlaces(old, layout)) {
      dispatch(clearAlignment());
    }
  };
