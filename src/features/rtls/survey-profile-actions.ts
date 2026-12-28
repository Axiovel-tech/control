/**
 * @file Thunks that load a survey profile into a cell and clear it. What the
 * slice then holds is stored for the next reload.
 */

import { type AppThunk } from '~/store/reducers';

import { rtlsSurveyProfileCleared, rtlsSurveyProfileLoaded } from './survey';
import { type RtlsSurveyProfile } from './survey-profile';
import { writeSurveyProfiles } from './survey-profile-storage';

const store = (): AppThunk => (_dispatch, getState) => {
  writeSurveyProfiles(getState().rtlsSurvey);
};

/**
 * Loads a profile into a cell: the cell's sketch starts again from it, and
 * it heads the recent profiles.
 */
export const loadRtlsSurveyProfile =
  (cell: string, profile: RtlsSurveyProfile): AppThunk =>
  (dispatch) => {
    dispatch(rtlsSurveyProfileLoaded({ cell, profile }));
    dispatch(store());
  };

/** Clears the loaded profile; the recent ones stay on offer. */
export const clearRtlsSurveyProfile = (): AppThunk => (dispatch) => {
  dispatch(rtlsSurveyProfileCleared());
  dispatch(store());
};
