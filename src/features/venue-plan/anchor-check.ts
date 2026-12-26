/**
 * @file Whether the surveyed anchors stand in the places that the anchor
 * layout gives them.
 *
 * A fit of all anchors shares the error of a moved one among all of them, and
 * two spots cannot show a move at all. So every spot is judged by where the
 * others put it, and at least three spots are needed.
 */

import { fitRegistration, residualOf } from './registration';
import type { AnchorMatch, VenueMatch } from './slice';
import type { PlanPoint } from './types';

/** Anchors closer together than this stand on one spot, metres. */
const SPOT = 1;

/** Spots that stand in their places agree at least this well, metres. */
const AGREE = 0.05;

export type AnchorCheck = {
  /** The largest gap of a spot, metres. */
  gap: number;
  /**
   * How far each spot is from where the others put it. While one is off for
   * sure, the others are judged without it; with measured spots, all are
   * judged by those.
   */
  spots: Array<{ slots: number[]; gap: number }>;
  /** The anchors of the spot that is off, when it is only one for sure. */
  slots?: number[];
  /** How far the heights are apart from those of the layout, metres. */
  heightGap: number;
};

const distance = (a: PlanPoint, b: PlanPoint) =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);

export const groupBySpot = <T extends { plan: PlanPoint }>(
  anchors: readonly T[]
): T[][] => {
  const spots: T[][] = [];
  for (const anchor of anchors) {
    const spot = spots.find(
      ([first]) => distance(first.plan, anchor.plan) < SPOT
    );
    if (spot) {
      spot.push(anchor);
    } else {
      spots.push([anchor]);
    }
  }

  return spots;
};

/** Whether the spots span an area: three of them, not in one line. */
const spanArea = (spots: AnchorMatch[][]): boolean => {
  const points = spots.map(([{ plan }]) => plan);
  return points.some((a, i) =>
    points.slice(i + 1).some((b, j) =>
      points.slice(i + j + 2).some((c) => {
        const cross =
          (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        const longest = Math.max(
          distance(a, b),
          distance(b, c),
          distance(a, c)
        );
        return Math.abs(cross) / longest >= SPOT;
      })
    )
  );
};

/** Height of the cell's zero over the floor, where the matches tell it. */
export const meanFloor = (matches: VenueMatch[]): number | undefined => {
  const floors = matches.flatMap(({ floor }) => floor ?? []);
  return floors.length === 0
    ? undefined
    : floors.reduce((sum, floor) => sum + floor, 0) / floors.length;
};

/** The largest distance of `matches` from where `others` put them. */
const gapFrom = (others: AnchorMatch[], matches: AnchorMatch[]): number => {
  const fit = fitRegistration(others, [0, 0]);
  return fit === undefined
    ? Infinity
    : Math.max(...matches.map((match) => residualOf(fit.registration, match)));
};

const heightGapOf = (matches: AnchorMatch[]): number => {
  const floors = matches.flatMap(({ floor }) => floor ?? []);
  return floors.length === 0 ? 0 : Math.max(...floors) - Math.min(...floors);
};

/** The gap of each spot, with the spot that is off when only one is for sure. */
const judge = (spots: AnchorMatch[][]) => {
  if (spots.length === 2) {
    // nothing but their distance can be wrong, and the fit halves that
    const gap = 2 * gapFrom(spots.flat(), spots.flat());
    return { odd: undefined, gaps: [gap, gap] };
  }

  const judged = spots.map((spot) => {
    const others = spots.filter((other) => other !== spot).flat();
    return {
      spot,
      others,
      gap: gapFrom(others, spot),
      rest: gapFrom(others, others),
    };
  });
  // The others agree with each other only when the moved one is left out. Two
  // others nearly always do, so three spots do not tell which one it is
  const [odd, next] = [...judged].sort((a, b) => a.rest - b.rest);
  const isClear =
    spots.length > 3 &&
    odd.rest <= AGREE &&
    next.rest >= Math.max(odd.rest + AGREE, 2 * odd.rest);
  return {
    odd: isClear ? odd.spot : undefined,
    gaps: judged.map(({ spot, gap }) =>
      isClear && spot !== odd.spot ? gapFrom(odd.others, spot) : gap
    ),
  };
};

/** Nothing when the anchors stand on too few spots to show a move. */
export const checkAnchors = (
  matches: AnchorMatch[]
): AnchorCheck | undefined => {
  const spots = groupBySpot(matches);
  if (!spanArea(spots)) {
    return undefined;
  }

  const placing = spots.filter(([{ check }]) => !check);
  const { odd, gaps } = judge(placing);
  const gapOf = (spot: AnchorMatch[]) =>
    gaps[placing.indexOf(spot)] ?? gapFrom(placing.flat(), spot);
  const judged = spots.map((spot) => ({
    slots: spot.map(({ slot }) => slot),
    gap: gapOf(spot),
  }));
  return {
    gap: Math.max(...judged.map(({ gap }) => gap)),
    spots: judged,
    ...(odd ? { slots: odd.map(({ slot }) => slot) } : {}),
    heightGap: heightGapOf(matches),
  };
};
