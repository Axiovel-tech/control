import Layers from '@mui/icons-material/Layers';
import Checkbox from '@mui/material/Checkbox';
import IconButton from '@mui/material/IconButton';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { Tooltip } from '@skybrush/mui-components';

import { getThreeDViewSettings } from '~/features/settings/selectors';
import { updateAppSettings } from '~/features/settings/slice';
import { useAppDispatch } from '~/store/hooks';

const LAYERS = [
  'showLimits',
  'showAnchors',
  'showNames',
  'showHomePositions',
  'showLandingPositions',
  'showTrajectoriesOfSelection',
  'showAxes',
] as const;

/** Chooses what is drawn over the hall. */
const LayersMenu = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const settings = useSelector(getThreeDViewSettings);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  return (
    <>
      <Tooltip content={t('threeDView.layers.title')}>
        <IconButton
          aria-label={t('threeDView.layers.title')}
          data-testid='three-d-layers'
          onClick={(event) => {
            setAnchor(event.currentTarget);
          }}
        >
          <Layers />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null);
        }}
      >
        {LAYERS.map((name) => (
          <MenuItem
            key={name}
            dense
            role='menuitemcheckbox'
            aria-checked={settings[name]}
            onClick={() => {
              dispatch(
                updateAppSettings('threeD', { [name]: !settings[name] })
              );
            }}
          >
            <Checkbox
              disableRipple
              checked={settings[name]}
              edge='start'
              size='small'
              tabIndex={-1}
            />
            <ListItemText>{t(`threeDView.layers.${name}`)}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

export default LayersMenu;
