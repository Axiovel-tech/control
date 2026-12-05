/**
 * @file Selectors of the loaded survey profile.
 */

import { type AppSelector } from '~/store/reducers';

import {
  type RtlsSurveyProfile,
  type RtlsSurveyProfileAnchor,
} from './survey-profile';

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
