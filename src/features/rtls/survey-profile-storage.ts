/**
 * @file Where the loaded survey profile and the recent ones outlive a
 * reload: this browser's local storage. Whatever is read back is checked as
 * a file would be, and an entry that does not pass is dropped. Storage that
 * is missing, full or refused is no error: the profiles are then kept only
 * until the page reloads.
 */

import { parseSurveyProfile, type RtlsSurveyProfile } from './survey-profile';
import { isRecord, toNumber, toText } from './wire-values';

/** A profile loaded into a cell. */
export type RtlsSurveyLoadedProfile = {
  cell: string;
  profile: RtlsSurveyProfile;
  /**
   * The survey ID of the last commit seen when the profile was loaded: an
   * anchor that stores a later one shows where it stores itself.
   */
  committedBefore?: number;
};

/** The profiles the survey slice holds. */
export type RtlsSurveyProfiles = {
  profile?: RtlsSurveyLoadedProfile;
  /** The last profiles loaded, newest first, one per name. */
  recentProfiles: RtlsSurveyProfile[];
};

const STORAGE_KEY = 'axio.rtlsSurvey.profiles';

const parsedOrNone = (raw: unknown): RtlsSurveyProfile[] => {
  const { profile } = parseSurveyProfile(raw);
  return profile === undefined ? [] : [profile];
};

const readLoaded = (raw: unknown): RtlsSurveyLoadedProfile | undefined => {
  if (!isRecord(raw)) {
    return undefined;
  }
  const cell = toText(raw.cell);
  const [profile] = parsedOrNone(raw.profile);
  if (cell === undefined || profile === undefined) {
    return undefined;
  }
  const committedBefore = toNumber(raw.committedBefore);
  return {
    cell,
    profile,
    ...(committedBefore === undefined ? {} : { committedBefore }),
  };
};

/** The profiles as stored; none when nothing usable is. */
export function readSurveyProfiles(): RtlsSurveyProfiles {
  try {
    const raw: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null'
    );
    if (!isRecord(raw)) {
      return { recentProfiles: [] };
    }
    const profile = readLoaded(raw.profile);
    return {
      ...(profile === undefined ? {} : { profile }),
      recentProfiles: Array.isArray(raw.recentProfiles)
        ? raw.recentProfiles.flatMap(parsedOrNone)
        : [],
    };
  } catch {
    return { recentProfiles: [] };
  }
}

/** Stores the profiles; does nothing where nothing can be stored. */
export function writeSurveyProfiles({
  profile,
  recentProfiles,
}: RtlsSurveyProfiles): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ profile, recentProfiles })
    );
  } catch {
    // kept until the page reloads
  }
}
