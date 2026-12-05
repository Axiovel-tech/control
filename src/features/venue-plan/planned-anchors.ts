/**
 * @file Where the venue plan reads the loaded survey profile: its name, its
 * venue and the anchors it plans, in plan coordinates.
 *
 * The survey profiles are not on this branch yet, so no profile is ever
 * loaded here; once they are, these become re-exports of
 * `~/features/rtls/survey-profile-selectors`.
 */

import type { AppSelector } from '~/store/reducers';

export type PlannedSurveyAnchor = {
  /** The anchor's row in its cell's table, as `RtlsAnchor.index`. */
  slot: number;
  name?: string;
  /** Where the anchor stands on the venue plan, metres. */
  plan: [number, number];
  height: number;
  tier: string;
  initiator?: boolean;
};

export type LoadedSurveyProfile = {
  name: string;
  /** The `id` of the venue plan the profile was made for. */
  venue: string;
};

export const getPlannedSurveyAnchors: AppSelector<
  PlannedSurveyAnchor[] | undefined
> = () => undefined;

export const getLoadedSurveyProfile: AppSelector<
  LoadedSurveyProfile | undefined
> = () => undefined;
