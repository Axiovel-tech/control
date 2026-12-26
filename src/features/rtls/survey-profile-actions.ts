/**
 * @file Thunks that load a survey profile and clear it. What the
 * slice then holds is stored for the next reload.
 */

import { type AppThunk } from '~/store/reducers';

import {
  rtlsSurveyPlaceMeasured,
  rtlsSurveyProfileCleared,
  rtlsSurveyProfileLoaded,
} from './survey';
import { type RtlsSurveyProfile } from './survey-profile';
import { writeSurveyProfiles } from './survey-profile-storage';

const store = (): AppThunk => (_dispatch, getState) => {
  writeSurveyProfiles(getState().rtlsSurvey);
};

/**
 * Loads a profile: the sketches start again from it, and it heads the recent
 * profiles.
 */
export const loadRtlsSurveyProfile =
  (profile: RtlsSurveyProfile): AppThunk =>
  (dispatch) => {
    dispatch(rtlsSurveyProfileLoaded(profile));
    dispatch(store());
  };

/** Keeps where the anchors in `slots` were measured to stand. */
export const setMeasuredPlace =
  (slots: number[], place?: [number, number]): AppThunk =>
  (dispatch) => {
    dispatch(rtlsSurveyPlaceMeasured({ slots, place, at: Date.now() }));
    dispatch(store());
  };

/** Clears the loaded profile; the recent ones stay on offer. */
export const clearRtlsSurveyProfile = (): AppThunk => (dispatch) => {
  dispatch(rtlsSurveyProfileCleared());
  dispatch(store());
};
