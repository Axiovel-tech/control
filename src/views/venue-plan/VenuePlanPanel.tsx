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
  getNeedsReview,
  getVenuePlan,
  getVenuePlanFit,
} from '~/features/venue-plan/selectors';
import {
  clearAlignment,
  loadVenuePlan,
  removeVenuePlan,
} from '~/features/venue-plan/slice';

import AlignmentDialog from './AlignmentDialog';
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
  const [open, setOpen] = useState(false);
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
      <PlanFileSection
        plan={plan}
        onLoad={(p) => dispatch(loadVenuePlan(p))}
        onRemove={() => dispatch(removeVenuePlan())}
      />
      {plan ? (
        <>
          <PlanDrawing plan={plan} matches={fit ? saved?.matches : undefined} />
          {stale && <Alert severity='warning'>{t('venuePlan.stale')}</Alert>}
          {!frame && <Alert severity='info'>{t('venuePlan.noFrame')}</Alert>}
          {fit ? (
            <>
              <Typography variant='subtitle2'>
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
          <Button
            variant='contained'
            data-testid='venue-align'
            onClick={() => setOpen(true)}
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
          {open && (
            <AlignmentDialog plan={plan} onClose={() => setOpen(false)} />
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
