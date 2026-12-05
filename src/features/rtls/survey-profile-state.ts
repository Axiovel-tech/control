/**
 * @file The survey slice's reducers of the loaded profile: one profile at a
 * time, bound to the cell it was loaded into, and the last ones loaded.
 */

import { type PayloadAction } from '@reduxjs/toolkit';

import { type RtlsSurveyProfile } from './survey-profile';
import { type RtlsSurveyProfiles } from './survey-profile-storage';
import { EMPTY_SKETCH, type RtlsSurveySketch } from './survey-sketch';

export {
  readSurveyProfiles,
  type RtlsSurveyProfiles,
} from './survey-profile-storage';

/** How many recent profiles the menu offers. */
export const RECENT_PROFILES = 5;

type ProfileState = RtlsSurveyProfiles & {
  sketches: Record<string, RtlsSurveySketch>;
  committedSurveyId?: number;
};

/**
 * What the survey slice keeps when the server changes: the next server
 * reports its own survey, but the sketches and the profiles are the venue's.
 */
export const keptAcrossServers = ({
  sketches,
  committedSurveyId,
  profile,
  recentProfiles,
}: ProfileState): ProfileState => ({
  sketches,
  committedSurveyId,
  profile,
  recentProfiles,
});

export const surveyProfileReducers = {
  /**
   * Loads a profile into a cell. The cell's sketch starts again from the
   * profile; who is left out of the survey stays.
   */
  rtlsSurveyProfileLoaded(
    state: ProfileState,
    {
      payload: { cell, profile },
    }: PayloadAction<{ cell: string; profile: RtlsSurveyProfile }>
  ) {
    state.profile = {
      cell,
      profile,
      ...(state.committedSurveyId === undefined
        ? {}
        : { committedBefore: state.committedSurveyId }),
    };
    state.recentProfiles = [
      profile,
      ...state.recentProfiles.filter(({ name }) => name !== profile.name),
    ].slice(0, RECENT_PROFILES);
    state.sketches[cell] = {
      ...EMPTY_SKETCH,
      excluded: state.sketches[cell]?.excluded ?? [],
    };
  },

  rtlsSurveyProfileCleared(state: ProfileState) {
    state.profile = undefined;
  },
};
