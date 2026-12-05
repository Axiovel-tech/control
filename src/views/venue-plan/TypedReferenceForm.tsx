/**
 * @file A reference point typed by hand: a spot on the plan (a pillar, a
 * wall corner or two numbers) and where it is in the cell.
 */

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type {
  CellPoint,
  PlanPoint,
  VenuePlan,
} from '~/features/venue-plan/types';

import NumberField from './NumberField';

type TypedReferenceFormProps = {
  plan: VenuePlan;
  onAdd: (reference: {
    pillarId?: string;
    label?: string;
    plan: PlanPoint;
    cell: CellPoint;
  }) => void;
};

const TYPED = '';

/** The plan spots offered by name: pillars by id, wall corners as `C<n>`. */
const namedSpots = (plan: VenuePlan) => [
  ...plan.pillars.map(({ id, center }) => ({
    key: `pillar:${id}`,
    label: id,
    pillarId: id,
    point: center,
  })),
  ...plan.walls.map((point, index) => ({
    key: `corner:${index}`,
    label: `C${index + 1}`,
    pillarId: undefined,
    point,
  })),
];

const TypedReferenceForm = ({ plan, onAdd }: TypedReferenceFormProps) => {
  const { t } = useTranslation();
  const [spotKey, setSpotKey] = useState(TYPED);
  const [typed, setTyped] = useState<PlanPoint>([0, 0]);
  const [cell, setCell] = useState<CellPoint>({ north: 0, east: 0 });
  const spots = namedSpots(plan);
  const spot = spots.find(({ key }) => key === spotKey);

  return (
    <Box
      data-testid='venue-plan-typed-reference'
      sx={{ display: 'flex', alignItems: 'flex-end', gap: 1, flexWrap: 'wrap' }}
    >
      <TextField
        select
        size='small'
        variant='standard'
        label={t('venuePlan.typed.spot')}
        value={spotKey}
        sx={{ minWidth: 96 }}
        slotProps={{ htmlInput: { 'data-testid': 'venue-plan-typed-spot' } }}
        onChange={(event) => setSpotKey(event.target.value)}
      >
        <MenuItem value={TYPED}>{t('venuePlan.typed.xy')}</MenuItem>
        {spots.map(({ key, label }) => (
          <MenuItem key={key} value={key}>
            {label}
          </MenuItem>
        ))}
      </TextField>
      {spot === undefined && (
        <>
          <NumberField
            label='x'
            value={typed[0]}
            testId='venue-plan-typed-x'
            onChange={(x) => setTyped([x, typed[1]])}
          />
          <NumberField
            label='y'
            value={typed[1]}
            testId='venue-plan-typed-y'
            onChange={(y) => setTyped([typed[0], y])}
          />
        </>
      )}
      <NumberField
        label={t('venuePlan.typed.north')}
        value={cell.north}
        testId='venue-plan-typed-north'
        onChange={(north) => setCell({ ...cell, north })}
      />
      <NumberField
        label={t('venuePlan.typed.east')}
        value={cell.east}
        testId='venue-plan-typed-east'
        onChange={(east) => setCell({ ...cell, east })}
      />
      <Button
        size='small'
        variant='outlined'
        data-testid='venue-plan-typed-add'
        onClick={() =>
          onAdd(
            spot === undefined
              ? { plan: typed, cell }
              : {
                  pillarId: spot.pillarId,
                  label: spot.label,
                  plan: spot.point,
                  cell,
                }
          )
        }
      >
        {t('venuePlan.typed.add')}
      </Button>
    </Box>
  );
};

export default TypedReferenceForm;
