import Assignment from '@mui/icons-material/Assignment';
import Clear from '@mui/icons-material/Clear';
import Delete from '@mui/icons-material/Delete';
import PositionHold from '@mui/icons-material/Flag';
import FlightLand from '@mui/icons-material/FlightLand';
import FlightTakeoff from '@mui/icons-material/FlightTakeoff';
import Home from '@mui/icons-material/Home';
import PlayArrow from '@mui/icons-material/PlayArrow';
import PowerSettingsNew from '@mui/icons-material/PowerSettingsNew';
import Refresh from '@mui/icons-material/Refresh';
import WbSunny from '@mui/icons-material/WbSunny';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import { bindActionCreators } from '@reduxjs/toolkit';
import type { TransportOptions } from '@skybrush/flockwave-spec';
import isEmpty from 'lodash-es/isEmpty';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { connect } from 'react-redux';
import { useInterval } from 'react-use';

import Colors from '~/components/colors';
import ToolbarDivider from '~/components/ToolbarDivider';
import { TooltipWithContainerFromContext as Tooltip } from '~/containerContext';
import { getPreferredCommunicationChannelIndex } from '~/features/mission/selectors';
import { UAV_SIGNAL_DURATION } from '~/features/settings/constants';
import { TWO_CLICK_MIN_GAP_STOP_MOTORS_MS } from '~/features/uav-control/two-click';
import {
  requestRemovalOfUAVsByIds,
  requestRemovalOfUAVsMarkedAsGone,
} from '~/features/uavs/actions';
import { openUAVDetailsDialog } from '~/features/uavs/details';
import { getUAVIdList } from '~/features/uavs/selectors';
import type { AppDispatch, RootState } from '~/store/reducers';
import { createUAVOperationThunks } from '~/utils/messaging';

import TwoClickIconButton from './TwoClickIconButton';

type Props = {
  broadcast: boolean;
  dispatch: AppDispatch;
  hideSeparators?: boolean;
  openUAVDetailsDialog: (id: string) => void;
  requestRemovalOfUAVsByIds: (ids: string[]) => void;
  requestRemovalOfUAVsMarkedAsGone: () => void;
  selectedUAVIds: string[];
  size?: 'small' | 'medium';
  startSeparator?: boolean;
};

/**
 * Main toolbar for controlling the UAVs.
 */
const UAVOperationsButtonGroup = ({
  broadcast,
  dispatch,
  hideSeparators,
  openUAVDetailsDialog,
  requestRemovalOfUAVsByIds,
  requestRemovalOfUAVsMarkedAsGone,
  selectedUAVIds,
  size,
  startSeparator,
}: Props) => {
  const { t } = useTranslation();
  const isSelectionEmpty = isEmpty(selectedUAVIds) && !broadcast;
  const isSelectionSingle = selectedUAVIds.length === 1 && !broadcast;

  // A stop command that reaches more than one drone takes a second click on
  // the same button: by broadcast, or to several selected drones
  const needsTwoClicks = broadcast || selectedUAVIds.length > 1;
  const armedLabel = (allLabel: string, label: string) =>
    broadcast
      ? allLabel
      : t('twoClickConfirm.commandForDrones', {
          command: label,
          n: selectedUAVIds.length,
        });

  const thunkOptions = {
    getTargetedUAVIds(state: RootState) {
      return broadcast ? getUAVIdList(state) : selectedUAVIds;
    },

    getTransportOptions(state: RootState) {
      const result: TransportOptions = {
        channel: getPreferredCommunicationChannelIndex(state),
      };

      if (broadcast) {
        result.broadcast = true;
        result.ignoreIds = true;
      }

      return result;
    },
  };

  const {
    flashLight,
    holdPosition,
    land,
    reset,
    returnToHome,
    shutdown,
    takeOff,
    turnMotorsOff,
    turnMotorsOn,
  } = bindActionCreators(createUAVOperationThunks(thunkOptions), dispatch);

  const [keepFlashing, setKeepFlashing] = useState(false);
  const flashLightsButtonOnClick = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (keepFlashing) {
        setKeepFlashing(false);
      } else if (event.shiftKey) {
        setKeepFlashing(true);
        flashLight();
      } else {
        flashLight();
      }
    },
    [flashLight, keepFlashing, setKeepFlashing]
  );

  useInterval(flashLight, keepFlashing ? UAV_SIGNAL_DURATION * 1000 : null);

  const fontSize = size === 'small' ? 'small' : 'medium';
  const iconSize = size;

  const flashLightsButton =
    size === 'small' ? (
      <Button
        startIcon={<WbSunny color={keepFlashing ? 'primary' : undefined} />}
        disabled={isSelectionEmpty}
        size={iconSize}
        onClick={flashLightsButtonOnClick}
      >
        {t('UAVOpButtonGrp.flashLights')}
      </Button>
    ) : (
      <Tooltip content={t('UAVOpButtonGrp.flashLights')}>
        <IconButton
          disabled={isSelectionEmpty}
          size={iconSize}
          onClick={flashLightsButtonOnClick}
        >
          <WbSunny
            fontSize={fontSize}
            color={keepFlashing ? 'primary' : undefined}
          />
        </IconButton>
      </Tooltip>
    );

  return (
    <>
      {!hideSeparators && startSeparator && (
        <ToolbarDivider orientation='vertical' />
      )}

      <Tooltip content={t('general.commands.takeoff')}>
        <IconButton
          disabled={isSelectionEmpty}
          size={iconSize}
          onClick={takeOff}
        >
          <FlightTakeoff fontSize={fontSize} />
        </IconButton>
      </Tooltip>

      {/* When these reach more than one drone (header broadcast on, or
          several drones selected) they take a second click on the same
          button */}
      <TwoClickIconButton
        armedLabel={armedLabel(
          t('largeControlButtonGroup.holdAll'),
          t('general.commands.positionHold')
        )}
        disabled={isSelectionEmpty}
        icon={<PositionHold fontSize={fontSize} />}
        label={t('general.commands.positionHold')}
        size={iconSize}
        twoClick={needsTwoClicks}
        onConfirm={(confirmedInPlace) => holdPosition({ confirmedInPlace })}
      />

      <TwoClickIconButton
        armedLabel={armedLabel(
          t('largeControlButtonGroup.RTHAll'),
          t('general.commands.returnToHome')
        )}
        disabled={isSelectionEmpty}
        icon={<Home fontSize={fontSize} />}
        label={t('general.commands.returnToHome')}
        size={iconSize}
        twoClick={needsTwoClicks}
        onConfirm={(confirmedInPlace) => returnToHome({ confirmedInPlace })}
      />

      <TwoClickIconButton
        armedLabel={armedLabel(
          t('largeControlButtonGroup.landAll'),
          t('general.commands.land')
        )}
        disabled={isSelectionEmpty}
        icon={<FlightLand fontSize={fontSize} />}
        label={t('general.commands.land')}
        size={iconSize}
        twoClick={needsTwoClicks}
        onConfirm={(confirmedInPlace) => land({ confirmedInPlace })}
      />

      {!hideSeparators && <ToolbarDivider orientation='vertical' />}

      {size !== 'small' && (
        <>
          <Tooltip content={t('UAVOpButtonGrp.details')}>
            <IconButton
              disabled={!isSelectionSingle}
              size={iconSize}
              onClick={() => openUAVDetailsDialog(selectedUAVIds[0])}
            >
              <Assignment />
            </IconButton>
          </Tooltip>
          {flashLightsButton}
        </>
      )}

      {!hideSeparators && <ToolbarDivider orientation='vertical' />}

      <Tooltip content={t('UAVOpButtonGrp.armMotors')}>
        <IconButton
          disabled={isSelectionEmpty}
          size={iconSize}
          onClick={turnMotorsOn}
        >
          <PlayArrow
            fontSize={fontSize}
            htmlColor={isSelectionEmpty ? undefined : Colors.warning}
          />
        </IconButton>
      </Tooltip>

      <Tooltip content={t('UAVOpButtonGrp.disarmMotors')}>
        <IconButton
          disabled={isSelectionEmpty}
          size={iconSize}
          onClick={turnMotorsOff}
        >
          <Clear
            fontSize={fontSize}
            htmlColor={isSelectionEmpty ? undefined : Colors.warning}
          />
        </IconButton>
      </Tooltip>

      {size === 'small' && flashLightsButton}

      {!hideSeparators && <ToolbarDivider orientation='vertical' />}

      <Tooltip content={t('general.commands.reboot')}>
        <IconButton disabled={isSelectionEmpty} size={iconSize} onClick={reset}>
          <Refresh
            htmlColor={isSelectionEmpty ? undefined : Colors.error}
            fontSize={fontSize}
          />
        </IconButton>
      </Tooltip>

      <TwoClickIconButton
        armedLabel={armedLabel(
          t('largeControlButtonGroup.stopMotorsAll'),
          t('general.commands.stopMotors')
        )}
        armedWarning={t('droneCommand.warning.stopMotors')}
        disabled={isSelectionEmpty}
        icon={
          <PowerSettingsNew
            htmlColor={isSelectionEmpty ? undefined : Colors.error}
            fontSize={fontSize}
          />
        }
        label={t('general.commands.stopMotors')}
        minGapMs={TWO_CLICK_MIN_GAP_STOP_MOTORS_MS}
        size={iconSize}
        twoClick={needsTwoClicks}
        onConfirm={(confirmedInPlace) => shutdown({ confirmedInPlace })}
      />

      {size !== 'small' && (
        <>
          {!hideSeparators && <ToolbarDivider orientation='vertical' />}

          <Tooltip
            content={
              isSelectionEmpty
                ? t('UAVOpButtonGrp.removeItemsMarkedGone')
                : t('UAVOpButtonGrp.removeSelectedItems')
            }
          >
            <IconButton
              size={iconSize}
              onClick={() =>
                isSelectionEmpty
                  ? requestRemovalOfUAVsMarkedAsGone()
                  : requestRemovalOfUAVsByIds(selectedUAVIds)
              }
            >
              <Delete />
            </IconButton>
          </Tooltip>
        </>
      )}
    </>
  );
};

export default connect(
  // mapStateToProps
  () => ({}),
  // mapDispatchToProps
  (dispatch) => ({
    ...bindActionCreators(
      {
        openUAVDetailsDialog,
        requestRemovalOfUAVsMarkedAsGone,
        requestRemovalOfUAVsByIds,
      },
      dispatch
    ),
    dispatch,
  })
)(UAVOperationsButtonGroup);
