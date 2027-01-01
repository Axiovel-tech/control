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
  /** The same above mean sea level, by the slot of the anchor that gives it. */
  floorsAmsl?: Record<number, number>;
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

type AnchorFloor = { slot: number; tier: string; height: number };

/** The floor each surveyed anchor gives, with the tier it is planned in. */
const anchorFloors = (
  anchors: ReadonlyArray<RtlsAnchor & { ned: { down: number } }>,
  profile: RtlsSurveyProfile
): AnchorFloor[] =>
  profile.anchors.flatMap(({ slot, height, tier }) => {
    const anchor = anchors.find(({ index }) => index === slot);
    return anchor === undefined
      ? []
      : [{ slot, tier, height: -anchor.ned.down - height }];
  });

const medianOfTier = (floors: readonly AnchorFloor[], tier: string) =>
  median(floors.flatMap((floor) => (floor.tier === tier ? floor.height : [])));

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

  const floors = anchorFloors(members, loaded.profile);
  const floor = median(floors.map(({ height }) => height));
  return floor === undefined
    ? { ...found, noFloor: 'otherAnchors' }
    : {
        ...found,
        floor,
        floorsAmsl: Object.fromEntries(
          floors.map(({ slot, height }) => [slot, originAmsl + height])
        ),
        tiersDiffer:
          spread(
            loaded.profile.tiers.flatMap(
              (tier) => medianOfTier(floors, tier) ?? []
            )
          ) > TIER_SPREAD_M,
      };
}
