import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { FormHeader as Header } from '@skybrush/mui-components';

import { getThreeDViewSettings } from '~/features/settings/selectors';
import { updateAppSettings } from '~/features/settings/slice';
import type { SettingsState } from '~/features/settings/types';
import { useAppDispatch } from '~/store/hooks';

type ThreeDSettings = SettingsState['threeD'];

const ThreeDViewTab = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const settings = useSelector(getThreeDViewSettings);
  const update = (updates: Partial<ThreeDSettings>) => {
    dispatch(updateAppSettings('threeD', updates));
  };

  const renderSelect = <K extends 'detail' | 'grid' | 'lighting'>(
    name: K,
    label: string,
    options: Array<[ThreeDSettings[K], string]>
  ) => (
    <FormControl fullWidth variant='filled'>
      <InputLabel id={`threed-${name}-label`}>{label}</InputLabel>
      <Select
        labelId={`threed-${name}-label`}
        value={settings[name]}
        onChange={(event) => {
          const option = options.find(([id]) => id === event.target.value);
          if (option) {
            update({ [name]: option[0] });
          }
        }}
      >
        {options.map(([id, text]) => (
          <MenuItem key={id} value={id}>
            {text}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );

  return (
    <Box>
      <FormGroup>
        <Header disablePadding>{t('settings.threeDView.environment')}</Header>
        <Box sx={{ display: 'flex', gap: 2 }}>
          {renderSelect('lighting', t('settings.threeDView.lighting'), [
            ['dark', t('settings.threeDView.dark')],
            ['light', t('settings.threeDView.light')],
          ])}
          {renderSelect('grid', t('settings.threeDView.grid'), [
            ['none', t('settings.threeDView.none')],
            ['1m', t('settings.threeDView.1m')],
            ['5m', t('settings.threeDView.5m')],
          ])}
        </Box>
      </FormGroup>
      <FormGroup>
        <Header>{t('settings.threeDView.rendering')}</Header>
        {renderSelect('detail', t('settings.threeDView.detail'), [
          ['auto', t('settings.threeDView.detailAuto')],
          ['low', t('settings.threeDView.detailLow')],
          ['medium', t('settings.threeDView.detailMedium')],
          ['high', t('settings.threeDView.detailHigh')],
        ])}
        <FormControlLabel
          label={t('settings.threeDView.showStatistics')}
          control={
            <Checkbox
              checked={settings.showStatistics}
              onChange={(event) => {
                update({ showStatistics: event.target.checked });
              }}
            />
          }
        />
      </FormGroup>
    </Box>
  );
};

export default ThreeDViewTab;
