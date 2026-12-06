/**
 * @file Finding a spot in the cell with two to four drones set down around
 * it, then using it as a reference point or as the show origin.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  type LocateRefusal,
  MAX_LOCATE_DRONES,
  MIN_LOCATE_DRONES,
  nearestPillar,
} from '~/features/venue-plan/locate';
import { planToCell } from '~/features/venue-plan/registration';
import type { VenuePlanLocated } from '~/features/venue-plan/slice';
import type {
  PlanPoint,
  Registration,
  VenuePlan,
} from '~/features/venue-plan/types';

import { toCm, toM } from './format';
import NumberField from './NumberField';

type LocateSectionProps = {
  plan: VenuePlan;
  registration?: Registration;
  located?: VenuePlanLocated;
  selectedCount: number;
  busy: boolean;
  refusal?: { reason: LocateRefusal; droneIds?: string[] };
  /** Orientation of the show's X axis, degrees. */
  showOrientation: number;
  onLocate: () => void;
  onAddReference: (reference: { pillarId?: string; plan: PlanPoint }) => void;
  /** Absent while the cell is not on the map. */
  onSetShowOrigin?: () => void;
};

const NO_PILLAR = '';

const LocatedResult = ({
  plan,
  registration,
  located,
  showOrientation,
  onAddReference,
  onSetShowOrigin,
}: Omit<
  LocateSectionProps,
  'located' | 'selectedCount' | 'busy' | 'refusal' | 'onLocate'
> & { located: VenuePlanLocated }) => {
  const { t } = useTranslation();
  const { centre, spread } = located;
  const nearest =
    registration === undefined
      ? undefined
      : nearestPillar(plan, registration, centre);
  const [pillarId, setPillarId] = useState(nearest?.pillar.id ?? NO_PILLAR);
  const [typed, setTyped] = useState<PlanPoint>([0, 0]);
  const pillar = plan.pillars.find(({ id }) => id === pillarId);
  const drawn =
    pillar === undefined || registration === undefined
      ? undefined
      : planToCell(registration, pillar.center);

  return (
    <Box
      data-testid='venue-plan-located'
      sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}
    >
      <Typography variant='body2' data-testid='venue-plan-located-centre'>
        {t('venuePlan.locate.centre', {
          north: toM(centre.north),
          east: toM(centre.east),
          spread: toCm(spread),
        })}
      </Typography>
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}
      >
        <TextField
          select
          size='small'
          variant='standard'
          label={t('venuePlan.locate.pillar')}
          value={pillarId}
          sx={{ minWidth: 120 }}
          slotProps={{
            htmlInput: { 'data-testid': 'venue-plan-locate-pillar' },
          }}
          onChange={(event) => setPillarId(event.target.value)}
        >
          <MenuItem value={NO_PILLAR}>
            {t('venuePlan.locate.noPillar')}
          </MenuItem>
          {plan.pillars.map(({ id }) => (
            <MenuItem key={id} value={id}>
              {id}
            </MenuItem>
          ))}
        </TextField>
        {drawn !== undefined && (
          <Typography variant='body2' data-testid='venue-plan-locate-offset'>
            {t('venuePlan.locate.offset', {
              cm: toCm(
                Math.hypot(drawn.north - centre.north, drawn.east - centre.east)
              ),
            })}
          </Typography>
        )}
        {pillar === undefined && (
          <>
            <NumberField
              label='x'
              value={typed[0]}
              testId='venue-plan-locate-x'
              onChange={(x) => setTyped([x, typed[1]])}
            />
            <NumberField
              label='y'
              value={typed[1]}
              testId='venue-plan-locate-y'
              onChange={(y) => setTyped([typed[0], y])}
            />
          </>
        )}
      </Box>
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}
      >
        <Button
          size='small'
          variant='outlined'
          data-testid='venue-plan-add-reference'
          onClick={() =>
            onAddReference(
              pillar === undefined
                ? { plan: typed }
                : { pillarId: pillar.id, plan: pillar.center }
            )
          }
        >
          {t('venuePlan.locate.addReference')}
        </Button>
        <Button
          size='small'
          variant='outlined'
          data-testid='venue-plan-set-origin'
          disabled={onSetShowOrigin === undefined}
          onClick={onSetShowOrigin}
        >
          {t('venuePlan.locate.setOrigin')}
        </Button>
        <Typography
          variant='caption'
          color={showOrientation === 0 ? 'text.secondary' : 'warning.main'}
          data-testid='venue-plan-show-orientation'
        >
          {t(
            showOrientation === 0
              ? 'venuePlan.locate.orientation'
              : 'venuePlan.locate.orientationNotZero',
            { degrees: showOrientation }
          )}
        </Typography>
      </Box>
    </Box>
  );
};

const LocateSection = ({
  located,
  selectedCount,
  busy,
  refusal,
  onLocate,
  ...rest
}: LocateSectionProps) => {
  const { t } = useTranslation();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      <Typography variant='caption' color='text.secondary'>
        {t('venuePlan.locate.hint', {
          min: MIN_LOCATE_DRONES,
          max: MAX_LOCATE_DRONES,
        })}
      </Typography>
      <Box>
        <Button
          size='small'
          variant='contained'
          disabled={busy}
          data-testid='venue-plan-locate'
          onClick={onLocate}
        >
          {busy
            ? t('venuePlan.locate.busy')
            : t('venuePlan.locate.button', { count: selectedCount })}
        </Button>
      </Box>
      {refusal !== undefined && (
        <Alert severity='warning' data-testid='venue-plan-locate-refusal'>
          {t(`venuePlan.locate.refusal.${refusal.reason}`, {
            min: MIN_LOCATE_DRONES,
            max: MAX_LOCATE_DRONES,
            drones: refusal.droneIds?.join(', ') ?? '',
          })}
        </Alert>
      )}
      {located !== undefined && (
        <LocatedResult
          key={`${located.centre.north},${located.centre.east}`}
          located={located}
          {...rest}
        />
      )}
    </Box>
  );
};

export default LocateSection;
