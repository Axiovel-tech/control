import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { getLoadedSurveyProfile } from '~/features/rtls/survey-profile-selectors';
import { importLayoutFile } from '~/features/venue-plan/actions';
import { getVenueLayout } from '~/features/venue-plan/anchor-layout';
import { useAppDispatch } from '~/store/hooks';

import { verbatim } from './format';
import { describeFileError } from './useVenueFile';

/** The anchor layout in use, and a way to load another one. */
const AnchorLayoutBar = ({ onLoaded }: { onLoaded: () => void }) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const name = useSelector(getLoadedSurveyProfile)?.name;
  const isOfVenue = useSelector(getVenueLayout) !== undefined;
  const [error, setError] = useState<string>();

  const load = async (file: File) => {
    try {
      await dispatch(importLayoutFile(file));
      setError(undefined);
      onLoaded();
    } catch (caught) {
      setError(describeFileError(caught, t));
    }
  };

  return (
    <Stack spacing={1} sx={{ flex: 1, minWidth: 0 }}>
      <Stack direction='row' alignItems='center' spacing={1}>
        <Typography variant='body2' color='text.secondary'>
          {t('venuePlan.layout')}
        </Typography>
        <Typography noWrap variant='body2' data-testid='venue-layout-name'>
          {name ?? t('venuePlan.layoutNone')}
        </Typography>
        <Button size='small' component='label' sx={{ flexShrink: 0 }}>
          {t('venuePlan.layoutLoad')}
          <input
            hidden
            type='file'
            accept='.json,application/json'
            data-testid='venue-layout-input'
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file !== undefined) {
                void load(file);
              }
            }}
          />
        </Button>
      </Stack>
      {error !== undefined && (
        <Alert severity='error' data-testid='venue-layout-error'>
          {error}
        </Alert>
      )}
      {name !== undefined && !isOfVenue && (
        <Alert severity='info' data-testid='venue-layout-elsewhere'>
          {t('venuePlan.layoutElsewhere', { name, ...verbatim })}
        </Alert>
      )}
    </Stack>
  );
};

export default AnchorLayoutBar;
