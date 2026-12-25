import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import { residualOf } from '~/features/venue-plan/registration';
import {
  getAlignment,
  getAnchorMatches,
  getNeedsReview,
  getVenue,
  getVenuePlan,
  getVenuePlanFit,
} from '~/features/venue-plan/selectors';
import { clearAlignment } from '~/features/venue-plan/slice';

import AlignmentDialog, { type AnchorStart } from './AlignmentDialog';
import { toCm } from './format';
import PlanDrawing from './PlanDrawing';
import PlanFileSection from './PlanFileSection';

const VenuePlanPanel = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const plan = useSelector(getVenuePlan);
  const fit = useSelector(getVenuePlanFit);
  const saved = useSelector(getAlignment);
  const stale = useSelector(getNeedsReview);
  const frame = useSelector(getCellFrameOnMap);
  const anchors = useSelector(getVenue)?.anchors;
  const anchorMatches = useSelector(getAnchorMatches);
  const [editing, setEditing] = useState<{ start?: AnchorStart }>();
  const checks = saved?.matches.filter((m) => m.check) ?? [];
  return (
    <Stack
      data-testid='venue-plan-panel'
      spacing={1}
      sx={{
        p: 1.5,
        height: '100%',
        overflow: 'auto',
        '& > :not(.venue-preview)': { flexShrink: 0 },
      }}
    >
      <PlanFileSection plan={plan} />
      {plan ? (
        <>
          <PlanDrawing plan={plan} matches={fit ? saved?.matches : undefined} />
          {stale && <Alert severity='warning'>{t('venuePlan.stale')}</Alert>}
          {!frame && <Alert severity='info'>{t('venuePlan.noFrame')}</Alert>}
          {fit ? (
            <>
              <Typography variant='subtitle2' data-testid='venue-fit'>
                {fit.residuals.length === 1
                  ? t('venuePlan.one')
                  : t('venuePlan.summary', {
                      count: fit.residuals.length,
                      gap: toCm(Math.max(...fit.residuals)),
                    })}
              </Typography>
              {checks.length > 0 && (
                <Typography variant='body2'>
                  {t('venuePlan.checks', {
                    gap: toCm(
                      Math.max(
                        ...checks.map((m) => residualOf(fit.registration, m))
                      )
                    ),
                  })}
                </Typography>
              )}
            </>
          ) : (
            <Typography variant='body2' color='text.secondary'>
              {t('venuePlan.start')}
            </Typography>
          )}
          {anchors && (
            <Button
              variant='contained'
              data-testid='venue-align-anchors'
              disabled={anchorMatches.length < 2}
              onClick={() =>
                setEditing({
                  start: { name: anchors.name, matches: anchorMatches },
                })
              }
            >
              {t('venuePlan.alignAnchors')}
            </Button>
          )}
          <Button
            variant={anchors ? 'outlined' : 'contained'}
            data-testid='venue-align'
            onClick={() => setEditing({})}
          >
            {fit ? t('venuePlan.edit') : t('venuePlan.align')}
          </Button>
          {saved && (
            <Button
              color='inherit'
              size='small'
              onClick={() => dispatch(clearAlignment())}
            >
              {t('venuePlan.clear')}
            </Button>
          )}
          {editing && (
            <AlignmentDialog
              plan={plan}
              start={editing.start}
              onClose={() => setEditing(undefined)}
            />
          )}
        </>
      ) : (
        <Typography variant='body2' color='text.secondary'>
          {t('venuePlan.empty')}
        </Typography>
      )}
    </Stack>
  );
};
export default VenuePlanPanel;
