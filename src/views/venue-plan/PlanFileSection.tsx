import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import type { VenuePlan } from '~/features/venue-plan/types';

import { useVenueFile } from './useVenueFile';
import VenueFileButton from './VenueFileButton';

const PlanFileSection = ({ plan }: { plan?: VenuePlan }) => {
  const { t } = useTranslation();
  const { error, isLoading, load, remove } = useVenueFile();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography
          variant='subtitle2'
          data-testid='venue-plan-name'
          sx={{ flex: 1, minWidth: 0 }}
          noWrap
        >
          {plan?.name ?? t('venuePlan.noPlan')}
        </Typography>
        <VenueFileButton
          variant={plan ? 'text' : 'contained'}
          disabled={isLoading}
          onFile={load}
        >
          {plan ? t('venuePlan.replace') : t('venuePlan.import')}
        </VenueFileButton>
        {plan !== undefined && (
          <Button
            size='small'
            color='inherit'
            data-testid='venue-plan-remove'
            onClick={remove}
          >
            {t('venuePlan.remove')}
          </Button>
        )}
      </Box>
      {error !== undefined && (
        <Alert severity='error' data-testid='venue-plan-import-error'>
          {error}
        </Alert>
      )}
    </Box>
  );
};

export default PlanFileSection;
