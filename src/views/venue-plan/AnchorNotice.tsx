import Alert from '@mui/material/Alert';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import {
  getAnchorCheck,
  getAnchorMatches,
} from '~/features/venue-plan/selectors';
import type { VenueAnchors } from '~/features/venue-plan/types';

import { toCm, verbatim } from './format';

/** An anchor farther than this from its place was moved, metres. */
export const MOVED = 0.2;

/** Says whether the anchors stand where the venue file has them. */
const AnchorNotice = ({
  anchors,
  isUsed,
}: {
  anchors: VenueAnchors;
  /** Whether the matches on screen are those of the anchors. */
  isUsed: boolean;
}) => {
  const { t } = useTranslation();
  const matched = useSelector(getAnchorMatches).map(({ slot }) => slot);
  const check = useSelector(getAnchorCheck);
  const { name, places } = anchors;
  const missing = places.filter(({ slot }) => !matched.includes(slot));
  const nameAll = (slots: number[]) =>
    slots.map((slot) => `A${slot}`).join(', ');
  const notSurveyed =
    missing.length > 0 &&
    t('venuePlan.anchorsMissing', {
      anchors: nameAll(missing.map(({ slot }) => slot)),
    });
  if (check === undefined) {
    return (
      <Alert severity='info' data-testid='venue-anchors-few'>
        {t('venuePlan.anchorsFew')} {notSurveyed}
      </Alert>
    );
  }

  if (check.gap > MOVED) {
    return (
      <Alert severity='warning' data-testid='venue-anchors-moved'>
        {check.slots === undefined
          ? t('venuePlan.anchorsUnclear', { name, ...verbatim })
          : t('venuePlan.anchorsMoved', {
              name,
              anchors: nameAll(check.slots),
              gap: toCm(check.gap),
              ...verbatim,
            })}
      </Alert>
    );
  }

  return (
    isUsed && (
      <Alert
        severity={missing.length > 0 ? 'warning' : 'info'}
        data-testid='venue-anchors-matched'
      >
        {t('venuePlan.anchorsMatched', { name, ...verbatim })} {notSurveyed}
      </Alert>
    )
  );
};

export default AnchorNotice;
