/**
 * @file The cell's initiators in one line: A, the time reference (A0), and
 * B, the second initiator, or that there is none. From `cellSettings`;
 * nothing while no A0 reports.
 */

import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { type RootState } from '~/store/reducers';

import { getRtlsCellSettings, getRtlsDeviceDisplayName } from './selectors';

const CellInitiators = () => {
  const { t } = useTranslation();
  const cell = useSelector(getRtlsCellSettings);
  const devices = useSelector((state: RootState) => state.rtls.devices.byId);
  if (cell?.reference === undefined) {
    return null;
  }
  const nameOf = (id: string) => {
    const device = devices[id];
    return device === undefined ? id : getRtlsDeviceDisplayName(device);
  };
  const a = nameOf(cell.reference);
  return (
    <Typography
      variant='body2'
      color='textSecondary'
      data-testid='rtls-cell-initiators'
    >
      {cell.secondInitiator === undefined
        ? t('rtlsCellSettings.initiators.single', { a })
        : t('rtlsCellSettings.initiators.pair', {
            a,
            b: nameOf(cell.secondInitiator),
          })}
    </Typography>
  );
};

export default CellInitiators;
