/**
 * @file Whether the surveyed anchors stand in the places that the venue file
 * gives them.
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
  /** How far the anchors are from the places in the file, metres. */
  gap: number;
  /** The anchors of the spot that is off, when it is only one for sure. */
  slots?: number[];
};

const distance = (a: PlanPoint, b: PlanPoint) =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);

const groupBySpot = (matches: AnchorMatch[]): AnchorMatch[][] => {
  const spots: AnchorMatch[][] = [];
  for (const match of matches) {
    const spot = spots.find(
      ([first]) => distance(first.plan, match.plan) < SPOT
    );
    if (spot) {
      spot.push(match);
    } else {
      spots.push([match]);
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
  if (fit === undefined) {
    return Infinity;
  }

  const zero = meanFloor(others);
  return Math.max(
    ...matches.map((match) =>
      Math.hypot(
        residualOf(fit.registration, match),
        zero === undefined || match.floor === undefined ? 0 : match.floor - zero
      )
    )
  );
};

/** Nothing when the anchors stand on too few spots to show a move. */
export const checkAnchors = (
  matches: AnchorMatch[]
): AnchorCheck | undefined => {
  const spots = groupBySpot(matches);
  if (!spanArea(spots)) {
    return undefined;
  }

  const judged = spots.map((spot) => {
    const others = spots.filter((other) => other !== spot).flat();
    return { spot, gap: gapFrom(others, spot), rest: gapFrom(others, others) };
  });
  // The others agree with each other only when the moved one is left out. Two
  // others nearly always do, so three spots do not tell which one it is
  const [odd, next] = judged.sort((a, b) => a.rest - b.rest);
  const isClear =
    spots.length > 3 &&
    odd.rest <= AGREE &&
    next.rest >= Math.max(odd.rest + AGREE, 2 * odd.rest);
  return {
    gap: Math.max(odd.gap, odd.rest),
    ...(isClear ? { slots: odd.spot.map(({ slot }) => slot) } : {}),
  };
};
