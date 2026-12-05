/**
 * @file Which pairs lay the plan over the cell, how well they agree, and
 * every pair with its residual under the fit.
 */

import Delete from '@mui/icons-material/Delete';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import type {
  VenuePlanFitState,
  VenuePlanPairWithResidual,
} from '~/features/venue-plan/selectors';
import type { VenuePlanFitSource } from '~/features/venue-plan/slice';

import { formatDegrees, formatPlanPoint, toCm } from './format';

type RegistrationSectionProps = {
  fitFrom: VenuePlanFitSource;
  fitState: VenuePlanFitState;
  pairs: VenuePlanPairWithResidual[];
  onFitFromChange: (fitFrom: VenuePlanFitSource) => void;
  onRemoveReference: (id: string) => void;
};

const FitStatus = ({ fitState }: { fitState: VenuePlanFitState }) => {
  const { t } = useTranslation();
  if (fitState.fit === undefined) {
    return (
      <Typography
        variant='body2'
        color='warning.main'
        data-testid='venue-plan-fit-status'
        data-fitted='false'
      >
        {t(`venuePlan.fit.reason.${fitState.reason}`)}
      </Typography>
    );
  }

  const { fit, pairCount, worst, turnDegrees } = fitState;
  return (
    <Typography
      variant='body2'
      data-testid='venue-plan-fit-status'
      data-fitted='true'
    >
      {t('venuePlan.fit.status', {
        count: pairCount,
        rms: toCm(fit.rms),
        worst: worst.label ?? formatPlanPoint(worst.plan),
        worstCm: toCm(worst.residual),
        turn: formatDegrees(turnDegrees),
      })}
    </Typography>
  );
};

const RegistrationSection = ({
  fitFrom,
  fitState,
  pairs,
  onFitFromChange,
  onRemoveReference,
}: RegistrationSectionProps) => {
  const { t } = useTranslation();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant='body2'>{t('venuePlan.fit.from')}</Typography>
        <ToggleButtonGroup
          exclusive
          size='small'
          value={fitFrom}
          data-testid='venue-plan-fit-from'
          onChange={(_event, value: VenuePlanFitSource | null) => {
            if (value !== null) {
              onFitFromChange(value);
            }
          }}
        >
          <ToggleButton value='anchors' data-testid='venue-plan-fit-anchors'>
            {t('venuePlan.fit.anchors')}
          </ToggleButton>
          <ToggleButton value='points' data-testid='venue-plan-fit-points'>
            {t('venuePlan.fit.points')}
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>
      <FitStatus fitState={fitState} />
      {pairs.length > 0 && (
        <Table size='small' padding='none' data-testid='venue-plan-pairs'>
          <TableHead>
            <TableRow>
              <TableCell>{t('venuePlan.pairs.name')}</TableCell>
              <TableCell>{t('venuePlan.pairs.source')}</TableCell>
              <TableCell align='right'>
                {t('venuePlan.pairs.residual')}
              </TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {pairs.map(
              ({ key, label, plan, source, residual, inFit, referenceId }) => (
                <TableRow
                  key={key}
                  data-testid={`venue-plan-pair-${key}`}
                  sx={inFit ? undefined : { opacity: 0.55 }}
                >
                  <TableCell>{label ?? formatPlanPoint(plan)}</TableCell>
                  <TableCell>{t(`venuePlan.pairs.${source}`)}</TableCell>
                  <TableCell align='right'>
                    {residual === undefined ? '–' : toCm(residual)}
                  </TableCell>
                  <TableCell align='right'>
                    {referenceId !== undefined && (
                      <IconButton
                        size='small'
                        aria-label={t('venuePlan.pairs.remove')}
                        data-testid={`venue-plan-remove-${key}`}
                        onClick={() => onRemoveReference(referenceId)}
                      >
                        <Delete fontSize='small' />
                      </IconButton>
                    )}
                  </TableCell>
                </TableRow>
              )
            )}
          </TableBody>
        </Table>
      )}
    </Box>
  );
};

export default RegistrationSection;
