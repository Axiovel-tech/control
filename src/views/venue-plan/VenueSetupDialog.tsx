import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { isVenueSetupOpen } from '~/features/session/selectors';
import { closeVenueSetup } from '~/features/session/slice';
import { getSurveyKey, getVenuePlan } from '~/features/venue-plan/selectors';
import { useAppDispatch } from '~/store/hooks';

import AlignmentEditor from './AlignmentEditor';
import { useVenueFile } from './useVenueFile';
import VenueFileButton from './VenueFileButton';

/** The venue and its place on the map: choose the file, align, apply. */
export const VenueSetup = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const plan = useSelector(getVenuePlan);
  const survey = useSelector(getSurveyKey);
  const { error, isLoading, load, remove } = useVenueFile();
  // The editor starts again with every new survey, until somebody works in it
  const [editing, setEditing] = useState<string>();
  const [round, setRound] = useState(0);
  const restart = () => {
    setEditing(undefined);
    setRound((count) => count + 1);
  };

  return (
    <>
      <DialogTitle component='div' sx={{ pb: 1 }}>
        <Stack direction='row' alignItems='center' spacing={1}>
          <Typography id='venue-setup-title' variant='h6' component='h2'>
            {t('venuePlan.setup')}
          </Typography>
          <Typography
            noWrap
            variant='body2'
            color='text.secondary'
            data-testid='venue-plan-name'
            sx={{ flex: 1, minWidth: 0 }}
          >
            {plan?.name}
          </Typography>
          {plan && (
            <>
              <VenueFileButton
                disabled={isLoading}
                onFile={async (file) => {
                  if (await load(file)) {
                    restart();
                  }
                }}
              >
                {t('venuePlan.replace')}
              </VenueFileButton>
              <Button
                size='small'
                color='inherit'
                data-testid='venue-plan-remove'
                onClick={remove}
              >
                {t('venuePlan.remove')}
              </Button>
            </>
          )}
        </Stack>
        {isLoading && <LinearProgress data-testid='venue-plan-importing' />}
        {error !== undefined && (
          <Alert severity='error' data-testid='venue-plan-import-error'>
            {error}
          </Alert>
        )}
      </DialogTitle>
      {plan ? (
        <AlignmentEditor
          key={`${round} ${editing ?? survey}`}
          plan={plan}
          onClose={onClose}
          onEdit={() => setEditing((opened) => opened ?? survey)}
          onRestart={restart}
        />
      ) : (
        <>
          <DialogContent>
            <Stack
              alignItems='center'
              justifyContent='center'
              spacing={2}
              sx={{ py: 4, textAlign: 'center' }}
            >
              <Typography color='text.secondary'>
                {t('venuePlan.empty')}
              </Typography>
              <VenueFileButton
                variant='contained'
                disabled={isLoading}
                onFile={load}
              >
                {t('venuePlan.import')}
              </VenueFileButton>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 1.5 }}>
            <Button color='inherit' onClick={onClose}>
              {t('venuePlan.close')}
            </Button>
          </DialogActions>
        </>
      )}
    </>
  );
};

const VenueSetupDialog = () => {
  const dispatch = useAppDispatch();
  const open = useSelector(isVenueSetupOpen);
  const hasVenue = useSelector(getVenuePlan) !== undefined;
  const close = () => dispatch(closeVenueSetup());

  return (
    <Dialog
      fullWidth
      open={open}
      maxWidth={hasVenue ? 'xl' : 'sm'}
      aria-labelledby='venue-setup-title'
      slotProps={{
        paper: {
          'data-testid': 'venue-setup-dialog',
          sx: hasVenue ? { height: 'calc(100dvh - 64px)' } : undefined,
        },
      }}
      onClose={close}
    >
      <VenueSetup onClose={close} />
    </Dialog>
  );
};

export default VenueSetupDialog;
