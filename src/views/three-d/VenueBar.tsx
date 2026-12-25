import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { getShowTitle } from '~/features/show/selectors';
import {
  getStage,
  getVenue,
  getVenuePlan,
} from '~/features/venue-plan/selectors';
import { chooseStage } from '~/features/venue-plan/slice';

/** Name of the venue, and the stage that the show stands on. */
const VenueBar = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const plan = useSelector(getVenuePlan);
  const stages = useSelector(getVenue)?.stages ?? [];
  const stage = useSelector(getStage);
  const show = useSelector(getShowTitle);

  return (
    <>
      <Typography noWrap variant='body2' sx={{ minWidth: 0, mx: 1 }}>
        {plan?.name}
      </Typography>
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
