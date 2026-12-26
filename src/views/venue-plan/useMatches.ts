import { useState } from 'react';
import { useSelector } from 'react-redux';

import { PLANNED_ALARM_M } from '~/features/rtls/survey-profile-compare';
import { residualOf } from '~/features/venue-plan/registration';
import {
  fitMatches,
  getAlignment,
  getAnchorCheck,
  getAnchorMatches,
  getSurveyKey,
} from '~/features/venue-plan/selectors';
import type { VenueMatch } from '~/features/venue-plan/slice';
import type { PlanPoint, VenuePlan } from '~/features/venue-plan/types';

/**
 * The matches somebody works on. They start from the applied ones, else from
 * the anchors where the layout has them. While the anchors place the venue,
 * every picked spot only checks it.
 */
export const useMatches = (plan: VenuePlan) => {
  const saved = useSelector(getAlignment);
  const survey = useSelector(getSurveyKey);
  const anchorMatches = useSelector(getAnchorMatches);
  const check = useSelector(getAnchorCheck);
  const canUseAnchors = check !== undefined && check.gap <= PLANNED_ALARM_M;

  const [applied] = useState(() =>
    saved?.survey === survey ? saved.matches : []
  );
  const [byHand, setByHand] = useState(
    () =>
      applied.length > 0 &&
      !(
        canUseAnchors &&
        applied.some((match) => match.slot !== undefined && !match.check)
      )
  );
  const [picked, setPicked] = useState(() =>
    byHand
      ? applied
      : applied.filter((match) => match.check && match.slot === undefined)
  );

  const usesAnchors = canUseAnchors && !byHand;
  const matches = usesAnchors ? [...anchorMatches, ...picked] : picked;
  const fit = fitMatches(plan, matches);
  const checkGaps = fit
    ? picked
        .filter((match) => match.check)
        .map((match) => residualOf(fit.registration, match))
    : [];

  return {
    matches,
    fit,
    /** Matches that place the venue, without the checks. */
    count: matches.filter((match) => !match.check).length,
    /** The spots a new pick must not repeat, by the side it is on. */
    taken: {
      plan: matches.map(({ plan: spot }) => spot),
      // an anchor may be picked to check where it stands
      map: picked.map(({ cell }): PlanPoint => [cell.north, cell.east]),
    },
    /** How far the anchors that place the venue are from their places. */
    anchorGap: usesAnchors ? check.gap : 0,
    /** The worst gap of a picked check, if there is one. */
    checkGap: checkGaps.length > 0 ? Math.max(...checkGaps) : undefined,
    canUseAnchors,
    usesAnchors,
    /** Somebody left the anchors, whether they could be used or not. */
    byHand,
    hasPicked: picked.length > 0,
    add(match: VenueMatch) {
      setByHand(!usesAnchors);
      setPicked([...picked, match]);
    },
    remove(removed: VenueMatch) {
      const next = picked.filter((match) => match !== removed);
      setPicked(usesAnchors || next.some((match) => !match.check) ? next : []);
    },
    undo: () => setPicked(picked.slice(0, -1)),
    clear: () => setPicked([]),
    /** Starts over with the anchors, or with spots matched by hand. */
    switchTo(mode: 'anchors' | 'hand') {
      setByHand(mode === 'hand');
      setPicked([]);
    },
  };
};
