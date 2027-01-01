/**
 * @file The survey slice's reducers of the loaded profile: one profile at a
 * time, and the last ones loaded.
 */

import { type PayloadAction } from '@reduxjs/toolkit';
import isEqual from 'lodash-es/isEqual';

import { type RtlsSurveyProfile } from './survey-profile';
import {
  type RtlsSurveyMeasuredPlaces,
  type RtlsSurveyProfiles,
} from './survey-profile-storage';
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

const placesOf = ({ venue, anchors }: RtlsSurveyProfile) => ({
  venue,
  places: anchors.map(({ slot, plan, height }) => ({ slot, plan, height })),
});

/** Whether two layouts have the anchors in the same places of one venue. */
export const isSamePlaces = (
  a: RtlsSurveyProfile | undefined,
  b: RtlsSurveyProfile
): boolean => a !== undefined && isEqual(placesOf(a), placesOf(b));

/**
 * Every sketch starts again; who is left out of the survey stays.
 */
const restartSketches = (state: ProfileState): void => {
  for (const key of Object.keys(state.sketches)) {
    state.sketches[key] = {
      ...EMPTY_SKETCH,
      excluded: state.sketches[key]?.excluded ?? [],
    };
  }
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
   * Loads a profile. The sketches start again from it; who is left out of the
   * survey stays, and what was measured on site as long as the places do.
   */
  rtlsSurveyProfileLoaded(
    state: ProfileState,
    { payload: profile }: PayloadAction<RtlsSurveyProfile>
  ) {
    const { measured, measuredAt } = isSamePlaces(
      state.profile?.profile,
      profile
    )
      ? (state.profile ?? {})
      : {};
    state.profile = {
      profile,
      ...(measured === undefined ? {} : { measured, measuredAt }),
      ...(state.committedSurveyId === undefined
        ? {}
        : { committedBefore: state.committedSurveyId }),
    };
    state.recentProfiles = [
      profile,
      ...state.recentProfiles.filter(({ name }) => name !== profile.name),
    ].slice(0, RECENT_PROFILES);
    restartSketches(state);
  },

  /** Sets where the anchors in `slots` were measured to stand, or forgets it. */
  rtlsSurveyPlaceMeasured(
    { profile }: ProfileState,
    {
      payload: { slots, place, at },
    }: PayloadAction<{
      slots: number[];
      place?: RtlsSurveyMeasuredPlaces[number];
      at?: number;
    }>
  ) {
    if (profile === undefined) {
      return;
    }
    const measured = { ...profile.measured };
    for (const slot of slots) {
      if (place === undefined) {
        delete measured[slot];
      } else {
        measured[slot] = place;
      }
    }
    profile.measured = measured;
    profile.measuredAt = at;
  },

  /**
   * Clears the loaded profile. The sketches start again, as they did when it
   * was loaded: what was drawn of them was the profile's.
   */
  rtlsSurveyProfileCleared(state: ProfileState) {
    if (state.profile !== undefined) {
      restartSketches(state);
    }
    state.profile = undefined;
  },
};
