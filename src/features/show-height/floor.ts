/**
 * @file The hall floor in the anchors' height frame, from the positions the
 * anchors store and the heights above the floor their profile plans.
 */

import type { RtlsSurveyProfile } from '~/features/rtls/survey-profile';
import type { RtlsAnchor } from '~/features/rtls/types';

import { TIER_SPREAD_M } from './constants';
import { median, spread } from './statistics';

/** Why there is no floor height. */
export type NoFloorReason =
  | 'noSurvey'
  | 'planar'
  | 'noOrigin'
  | 'noProfile'
  | 'otherAnchors';

/** The survey the anchors of a cell store, as far as heights go. */
export type SurveyHeights = {
  /** The survey most anchors of the cell store. */
  surveyId?: number;
  /** The altitude of the frame's height 0 above mean sea level. */
  originAmsl?: number;
  /** The survey measured no height: every anchor was declared at one. */
  planar: boolean;
  /** The hall floor in the frame; absent for `noFloor`. */
  floor?: number;
  noFloor?: NoFloorReason;
  /** Two tiers of anchors disagree on where the floor is. */
  tiersDiffer: boolean;
};

type LoadedProfile = { cell: string; profile: RtlsSurveyProfile };

/** The value that occurs most often; the first of them on a tie. */
const mostFrequent = <T>(values: readonly T[]): T | undefined => {
  const counts = new Map<T, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).at(0)?.[0];
};

const hasSurvey = (
  anchor: RtlsAnchor
): anchor is RtlsAnchor & { surveyId: number; ned: { down: number } } =>
  anchor.surveyId !== undefined && anchor.ned?.down !== undefined;

/** The floor each surveyed anchor gives, by the tier it is planned in. */
const floorsByTier = (
  anchors: ReadonlyArray<RtlsAnchor & { ned: { down: number } }>,
  profile: RtlsSurveyProfile
): Map<string, number[]> => {
  const floors = new Map<string, number[]>();
  for (const { slot, height, tier } of profile.anchors) {
    const anchor = anchors.find(({ index }) => index === slot);
    if (anchor !== undefined) {
      const floor = -anchor.ned.down - height;
      floors.set(tier, [...(floors.get(tier) ?? []), floor]);
    }
  }
  return floors;
};

/**
 * Reads the floor from the anchors of the profile's cell, or without a
 * profile what the anchors alone say. Anchors that store another survey than
 * most of the cell do not count.
 */
export function surveyHeights(
  anchors: readonly RtlsAnchor[],
  loaded: LoadedProfile | undefined
): SurveyHeights {
  const surveyed = anchors.filter(hasSurvey);
  const cell = surveyed.some((anchor) => anchor.cell === loaded?.cell)
    ? loaded?.cell
    : mostFrequent(surveyed.map((anchor) => anchor.cell));
  const inCell = surveyed.filter((anchor) => anchor.cell === cell);
  const online = inCell.filter(({ active }) => active);
  const surveyId = mostFrequent(
    (online.length > 0 ? online : inCell).map((anchor) => anchor.surveyId)
  );
  if (surveyId === undefined) {
    return { planar: false, noFloor: 'noSurvey', tiersDiffer: false };
  }

  const members = inCell.filter((anchor) => anchor.surveyId === surveyId);
  const originAmsl = median(
    members.flatMap(({ amsl, ned }) =>
      amsl === undefined ? [] : [amsl + ned.down]
    )
  );
  const found = {
    surveyId,
    ...(originAmsl === undefined ? {} : { originAmsl }),
    planar: members.some(({ planar }) => planar),
    tiersDiffer: false,
  };
  if (found.planar) {
    return { ...found, noFloor: 'planar' };
  }
  if (loaded === undefined || loaded.cell !== cell) {
    return { ...found, noFloor: 'noProfile' };
  }
  if (originAmsl === undefined) {
    return { ...found, noFloor: 'noOrigin' };
  }

  const floors = [...floorsByTier(members, loaded.profile).values()];
  const floor = median(floors.flat());
  return floor === undefined
    ? { ...found, noFloor: 'otherAnchors' }
    : {
        ...found,
        floor,
        tiersDiffer:
          spread(floors.map((tier) => median(tier) ?? 0)) > TIER_SPREAD_M,
      };
}
