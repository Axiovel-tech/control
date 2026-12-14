/**
 * @file Selectors of the loaded survey profile.
 */

import { createSelector } from '@reduxjs/toolkit';

import { type AppSelector, type RootState } from '~/store/reducers';

import {
  type RtlsSurveyProfile,
  type RtlsSurveyProfileAnchor,
} from './survey-profile';
import {
  type RtlsSurveyProfilePage,
  surveyProfilePage,
} from './survey-profile-page';
import { getRtlsSurveyPage } from './survey-selectors';

/** Selector that returns the loaded survey profile, whatever its cell. */
export const getLoadedSurveyProfile: AppSelector<
  RtlsSurveyProfile | undefined
> = (state) => state.rtlsSurvey.profile?.profile;

/**
 * Selector that returns the planned anchors of the loaded profile, in slot
 * order; `undefined` while none is loaded.
 */
export const getPlannedSurveyAnchors: AppSelector<
  RtlsSurveyProfileAnchor[] | undefined
> = (state) => getLoadedSurveyProfile(state)?.anchors;

/**
 * Selector that returns what the survey page of a cell shows of the profile
 * loaded into it (`surveyProfilePage`).
 */
export const getRtlsSurveyProfilePage: AppSelector<
  RtlsSurveyProfilePage | undefined,
  [string]
> = createSelector(
  [
    (state: RootState) => state.rtlsSurvey.profile,
    (state: RootState) => state.rtlsSurvey.fittedRequest,
    getRtlsSurveyPage,
    (_state: RootState, cell: string) => cell,
  ],
  surveyProfilePage
);
