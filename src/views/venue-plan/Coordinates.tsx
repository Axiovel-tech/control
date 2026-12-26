import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { PlanPoint } from '~/features/venue-plan/types';

import { parseDecimal } from './format';

/** A spot by its numbers: on the map north and east, on the drawing x and y. */
const Coordinates = ({
  map,
  onEdit,
  onPick,
}: {
  map: boolean;
  onEdit: () => void;
  onPick: (point: PlanPoint) => void;
}) => {
  const { t } = useTranslation();
  const [values, setValues] = useState(['', '']);
  const [a, b] = values.map(parseDecimal);
  const labels = map
    ? [t('venuePlan.north'), t('venuePlan.east')]
    : [t('venuePlan.x'), t('venuePlan.y')];
  return (
    <Stack direction='row' spacing={1} alignItems='center' sx={{ mt: 1 }}>
      {labels.map((label, i) => (
        <TextField
          key={label}
          size='small'
          label={label}
          value={values[i]}
          slotProps={{ htmlInput: { inputMode: 'decimal' } }}
          onChange={(event) => {
            onEdit();
            setValues(values.map((v, j) => (j === i ? event.target.value : v)));
          }}
        />
      ))}
      <Button
        disabled={a === undefined || b === undefined}
        onClick={() => {
          if (a !== undefined && b !== undefined) {
            onPick([a, b]);
            setValues(['', '']);
          }
        }}
      >
        {t('venuePlan.use')}
      </Button>
    </Stack>
  );
};

export default Coordinates;
