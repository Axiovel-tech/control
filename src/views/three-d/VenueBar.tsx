import Architecture from '@mui/icons-material/Architecture';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { openVenueSetup } from '~/features/session/slice';
import { getShowTitle } from '~/features/show/selectors';
import {
  getStage,
  getVenue,
  getVenuePlan,
} from '~/features/venue-plan/selectors';
import { chooseStage } from '~/features/venue-plan/slice';

/** Opens the setup of the venue, and chooses the stage of the show. */
const VenueBar = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const plan = useSelector(getVenuePlan);
  const stages = useSelector(getVenue)?.stages ?? [];
  const stage = useSelector(getStage);
  const show = useSelector(getShowTitle);

  return (
    <>
      <Button
        color='inherit'
        data-testid='venue-setup'
        size='small'
        startIcon={<Architecture />}
        title={t('venuePlan.setup')}
        sx={{ minWidth: 0, mr: 1 }}
        onClick={() => dispatch(openVenueSetup())}
      >
        <Typography noWrap component='span' variant='body2'>
          {plan?.name ?? t('venuePlan.setup')}
        </Typography>
      </Button>
      {stage !== undefined && stages.length > 1 && (
        <Select
          disableUnderline
          size='small'
          variant='standard'
          value={stage.id}
          inputProps={{ 'aria-label': t('threeDView.stage') }}
          data-testid='three-d-stage'
          sx={{ typography: 'body2', minWidth: 80 }}
          onChange={({ target }) => {
            dispatch(chooseStage({ show, stage: target.value }));
          }}
        >
          {stages.map(({ id, name }) => (
            <MenuItem key={id} value={id}>
              {name}
            </MenuItem>
          ))}
        </Select>
      )}
    </>
  );
};

export default VenueBar;
