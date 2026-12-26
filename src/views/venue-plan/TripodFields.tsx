import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import format from 'date-fns/format';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { setMeasuredPlace } from '~/features/rtls/survey-profile-actions';
import { PLANNED_OK_M } from '~/features/rtls/survey-profile-compare';
import { getVenueLayout } from '~/features/venue-plan/anchor-layout';
import { getTripods } from '~/features/venue-plan/selectors';
import type { PlanPoint } from '~/features/venue-plan/types';
import { useAppDispatch } from '~/store/hooks';

import { nameAnchors, parseDecimal, toCm, toM } from './format';

type Tripod = ReturnType<typeof getTripods>[number];

const textsOf = (place?: PlanPoint) => place?.map(toM) ?? ['', ''];

/** One tripod: where it was measured to stand, and how well that fits. */
const TripodRow = ({
  tripod: { slots, plan, measured, gap },
  onEdit,
}: {
  tripod: Tripod;
  onEdit: () => void;
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [texts, setTexts] = useState(() => textsOf(measured));
  const testId = `venue-tripod-${slots[0]}`;
  const values = texts.map(parseDecimal);
  const [x, y] = values;
  const isHalf = (x === undefined) !== (y === undefined);

  const save = () => {
    const place: PlanPoint | undefined =
      x === undefined || y === undefined ? undefined : [x, y];
    if (textsOf(place).join() !== textsOf(measured).join()) {
      onEdit();
      dispatch(setMeasuredPlace(slots, place));
    }
  };

  return (
    <Stack direction='row' alignItems='center' spacing={1} data-testid={testId}>
      <Typography variant='body2' sx={{ minWidth: 56 }}>
        {nameAnchors(slots, ' · ')}
      </Typography>
      {(['x', 'y'] as const).map((axis, i) => (
        <TextField
          key={axis}
          size='small'
          label={t(`venuePlan.tripod.${axis}`)}
          placeholder={toM(plan[i])}
          value={texts[i]}
          error={
            values[i] === undefined && (isHalf || texts[i].trim().length > 0)
          }
          sx={{ width: 84 }}
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: {
              inputMode: 'decimal',
              'data-testid': `${testId}-${axis}`,
            },
          }}
          onChange={({ target: { value } }) =>
            setTexts(texts.map((text, j) => (j === i ? value : text)))
          }
          onBlur={save}
          onKeyDown={({ key }) => {
            if (key === 'Enter') {
              save();
            }
          }}
        />
      ))}
      {gap !== undefined && (
        <Typography
          variant='body2'
          data-testid={`${testId}-gap`}
          color={gap > PLANNED_OK_M ? 'warning.main' : 'text.secondary'}
          sx={{ minWidth: 56, fontVariantNumeric: 'tabular-nums' }}
        >
          {t('venuePlan.tripod.gap', { gap: toCm(gap) })}
        </Typography>
      )}
    </Stack>
  );
};

/** Where every tripod stands, by the layout or as somebody measured it. */
const TripodFields = ({ onEdit }: { onEdit: () => void }) => {
  const { t } = useTranslation();
  const tripods = useSelector(getTripods);
  const measuredAt = useSelector(getVenueLayout)?.measuredAt;
  const isMeasured = tripods.some(({ measured }) => measured !== undefined);
  return (
    <Box>
      <Typography variant='caption' color='text.secondary'>
        {t('venuePlan.tripod.hint')}{' '}
        {isMeasured && measuredAt !== undefined && (
          <strong>
            {t('venuePlan.tripod.measuredAt', {
              time: format(measuredAt, 'd MMM yyyy, HH:mm'),
            })}
          </strong>
        )}
      </Typography>
      <Stack direction='row' flexWrap='wrap' columnGap={3} rowGap={1} mt={1}>
        {tripods.map((tripod) => (
          <TripodRow
            key={`${tripod.slots.join()} ${tripod.plan.join()}`}
            tripod={tripod}
            onEdit={onEdit}
          />
        ))}
      </Stack>
    </Box>
  );
};

export default TripodFields;
