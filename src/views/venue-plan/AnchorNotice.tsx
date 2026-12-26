import Alert from '@mui/material/Alert';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import {
  PLANNED_ALARM_M,
  PLANNED_OK_M,
} from '~/features/rtls/survey-profile-compare';
import {
  getAnchorCheck,
  getAnchorMatches,
  getAnchorPlaces,
} from '~/features/venue-plan/selectors';

import { nameAnchors, toCm } from './format';

/** Two notices leave room for the drawings below. */
const DENSE = { py: 0 };

/** Says how well the anchors stand where the layout has them. */
const AnchorNotice = () => {
  const { t } = useTranslation();
  const matched = useSelector(getAnchorMatches).map(({ slot }) => slot);
  const places = useSelector(getAnchorPlaces);
  const check = useSelector(getAnchorCheck);
  const missing = places
    .map(({ slot }) => slot)
    .filter((slot) => !matched.includes(slot));
  const notSurveyed =
    missing.length > 0 &&
    t('venuePlan.anchorsMissing', { anchors: nameAnchors(missing) });
  if (check === undefined) {
    return (
      <Alert severity='info' data-testid='venue-anchors-few'>
        {t('venuePlan.anchorsFew')} {notSurveyed}
      </Alert>
    );
  }

  const { gap, slots, heightGap } = check;
  return (
    <>
      {gap > PLANNED_OK_M ? (
        <Alert severity='warning' data-testid='venue-anchors-moved' sx={DENSE}>
          {slots === undefined
            ? t('venuePlan.anchorsUnclear')
            : t('venuePlan.anchorsMoved', {
                anchors: nameAnchors(slots),
                gap: toCm(gap),
              })}{' '}
          {t(
            gap > PLANNED_ALARM_M
              ? 'venuePlan.anchorsWrong'
              : 'venuePlan.anchorsFix'
          )}
        </Alert>
      ) : (
        <Alert
          severity={missing.length > 0 ? 'warning' : 'info'}
          data-testid='venue-anchors-matched'
          sx={DENSE}
        >
          {t('venuePlan.anchorsMatched')} {notSurveyed}
        </Alert>
      )}
      {heightGap > PLANNED_OK_M && (
        <Alert severity='info' data-testid='venue-anchors-heights' sx={DENSE}>
          {t('venuePlan.anchorsHeights', { gap: toCm(heightGap) })}
        </Alert>
      )}
    </>
  );
};

export default AnchorNotice;
