/**
 * @file The dev survey profile of the tests, "Box A": A0..A3 on the low
 * tier at 0.65 m, A4..A7 on the top tier at 7.30 m right above them, A0 and
 * A1 initiating, framed on A0, A1 and A2.
 */

import {
  parseSurveyProfile,
  type RtlsSurveyProfile,
} from '~/features/rtls/survey-profile';

import BOX_A from '../fixtures/survey-profile-box-a.json';

export { BOX_A };

// non-null: the fixture is a valid profile, which its own test checks
export const BOX_A_PROFILE: RtlsSurveyProfile =
  parseSurveyProfile(BOX_A).profile!;

/** Box A with some members of the file replaced, then parsed. */
export const boxAProfile = (
  change: Partial<RtlsSurveyProfile>
): RtlsSurveyProfile => parseSurveyProfile({ ...BOX_A, ...change }).profile!;
