import Clear from '@mui/icons-material/Clear';
import PositionHold from '@mui/icons-material/Flag';
import FlightLand from '@mui/icons-material/FlightLand';
import Home from '@mui/icons-material/Home';
import PlayArrow from '@mui/icons-material/PlayArrow';
import PowerSettingsNew from '@mui/icons-material/PowerSettingsNew';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { bindActionCreators } from '@reduxjs/toolkit';
import PropTypes from 'prop-types';
import { withTranslation } from 'react-i18next';
import { connect } from 'react-redux';

import { makeStyles } from '@skybrush/app-theme-mui';

import ColoredButton from '~/components/ColoredButton';
import Colors from '~/components/colors';
import {
  areFlightCommandsBroadcast,
  getPreferredCommunicationChannelIndex,
  getUAVIdsParticipatingInMission,
} from '~/features/mission/selectors';
import { setCommandsAreBroadcast } from '~/features/mission/slice';
import { chooseShowPanelTargets } from '~/features/uav-control/targets';
import { TWO_CLICK_MIN_GAP_STOP_MOTORS_MS } from '~/features/uav-control/two-click';
import { getSelectedUAVIds, getUAVIdList } from '~/features/uavs/selectors';
import { createUAVOperationThunks } from '~/utils/messaging';

import StartMethodExplanation from './StartMethodExplanation';
import TwoClickColoredButton from './TwoClickColoredButton';

const useStyles = makeStyles((theme) => ({
  root: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  },

  scrollable: {
    overflow: 'auto',
  },

  button: {
    flex: 1,
    margin: theme.spacing(0.5),
    lineHeight: '1 !important',
  },

  divider: {
    borderTopWidth: '2px',
  },
}));

const LargeControlButtonGroup = ({
  broadcast,
  onChangeBroadcastMode,
  selectedUAVIds,
  t,
  uavActions,
}) => {
  const classes = useStyles();

  // A stop command that reaches more than one drone takes a second click on
  // the same button: by broadcast, or to several selected drones
  const needsTwoClicks = broadcast || selectedUAVIds.length > 1;
  const armedLabel = (label) =>
    broadcast
      ? label
      : t('twoClickConfirm.commandForDrones', {
          command: label,
          n: selectedUAVIds.length,
        });
  return (
    <>
      <StartMethodExplanation />
      <Divider className={classes.divider} />
      <Box display='flex' alignItems='center' flexDirection='row' mt={0.5}>
        <Box flex='1' textAlign='right'>
          <Typography
            variant='body2'
            color={!broadcast ? 'textPrimary' : 'textSecondary'}
          >
            {t('largeControlButtonGroup.selectionOnly')}
          </Typography>
        </Box>
        <Switch checked={broadcast} onChange={onChangeBroadcastMode} />
        <Box flex='1'>
          <Typography
            variant='body2'
            color={broadcast ? 'textPrimary' : 'textSecondary'}
          >
            {t('largeControlButtonGroup.broadcast')}
          </Typography>
        </Box>
      </Box>
      <Box display='flex' flexDirection='row' flex={1}>
        <ColoredButton
          className={classes.button}
          color={Colors.success}
          icon={<PlayArrow fontSize='inherit' />}
          onClick={uavActions.turnMotorsOn}
        >
          {broadcast
            ? t('largeControlButtonGroup.armAll')
            : t('largeControlButtonGroup.arm')}
        </ColoredButton>
        <ColoredButton
          className={classes.button}
          color={Colors.info}
          icon={<Clear fontSize='inherit' />}
          onClick={uavActions.turnMotorsOff}
        >
          {broadcast
            ? t('largeControlButtonGroup.disarmAll')
            : t('largeControlButtonGroup.disarm')}
        </ColoredButton>
      </Box>
      {/* A stop command that reaches more than one drone takes a second
          click on the same button; for a single selected drone, Hold and
          Land take one click and the others ask in a dialog */}
      <Box display='flex' flexDirection='row' flex={1}>
        <TwoClickColoredButton
          className={classes.button}
          color={Colors.positionHold}
          icon={<PositionHold fontSize='inherit' />}
          label={
            broadcast
              ? t('largeControlButtonGroup.holdAll')
              : t('largeControlButtonGroup.hold')
          }
          armedLabel={armedLabel(
            broadcast
              ? t('largeControlButtonGroup.holdAll')
              : t('largeControlButtonGroup.hold')
          )}
          twoClick={needsTwoClicks}
          onConfirm={(confirmedInPlace) =>
            uavActions.holdPosition({ confirmedInPlace })
          }
        />
        <TwoClickColoredButton
          className={classes.button}
          color={Colors.warning}
          icon={<Home fontSize='inherit' />}
          label={
            broadcast
              ? t('largeControlButtonGroup.RTHAll')
              : t('largeControlButtonGroup.RTH')
          }
          armedLabel={armedLabel(
            broadcast
              ? t('largeControlButtonGroup.RTHAll')
              : t('largeControlButtonGroup.RTH')
          )}
          twoClick={needsTwoClicks}
          onConfirm={(confirmedInPlace) =>
            uavActions.returnToHome({ confirmedInPlace })
          }
        />
      </Box>
      <Box display='flex' flexDirection='row' flex={1} mb={0.5}>
        <TwoClickColoredButton
          className={classes.button}
          color={Colors.seriousWarning}
          icon={<FlightLand fontSize='inherit' />}
          label={
            broadcast
              ? t('largeControlButtonGroup.landAll')
              : t('largeControlButtonGroup.land')
          }
          armedLabel={armedLabel(
            broadcast
              ? t('largeControlButtonGroup.landAll')
              : t('largeControlButtonGroup.land')
          )}
          twoClick={needsTwoClicks}
          onConfirm={(confirmedInPlace) =>
            uavActions.land({ confirmedInPlace })
          }
        />
        <TwoClickColoredButton
          className={classes.button}
          color={Colors.error}
          icon={<PowerSettingsNew fontSize='inherit' />}
          label={
            broadcast
              ? t('largeControlButtonGroup.stopMotorsAll')
              : t('largeControlButtonGroup.stopMotors')
          }
          armedLabel={armedLabel(
            broadcast
              ? t('largeControlButtonGroup.stopMotorsAll')
              : t('largeControlButtonGroup.stopMotors')
          )}
          armedWarning={t('droneCommand.warning.stopMotors')}
          minGapMs={TWO_CLICK_MIN_GAP_STOP_MOTORS_MS}
          twoClick={needsTwoClicks}
          onConfirm={(confirmedInPlace) =>
            uavActions.shutdown({ confirmedInPlace })
          }
        />
      </Box>
    </>
  );
};

LargeControlButtonGroup.propTypes = {
  broadcast: PropTypes.bool,
  onChangeBroadcastMode: PropTypes.func,
  selectedUAVIds: PropTypes.arrayOf(PropTypes.string),
  t: PropTypes.func,
  uavActions: PropTypes.objectOf(PropTypes.func),
};

export default connect(
  // mapStateToProps
  (state) => ({
    allUAVIdsInMission: getUAVIdsParticipatingInMission(state),
    broadcast: areFlightCommandsBroadcast(state),
    channel: getPreferredCommunicationChannelIndex(state),
    selectedUAVIds: getSelectedUAVIds(state),
  }),
  // mapDispatchToProps
  (dispatch) => ({
    onChangeBroadcastMode: (event) =>
      dispatch(setCommandsAreBroadcast(Boolean(event.target.checked))),

    uavActions: bindActionCreators(
      createUAVOperationThunks({
        /* In broadcast mode the message lists the show's drones (or every
         * known drone when none is mapped) and the server broadcasts it; in
         * selection mode it goes to the selected drones. */
        getTargetedUAVIds(state) {
          return chooseShowPanelTargets({
            broadcast: areFlightCommandsBroadcast(state),
            missionUAVIds: getUAVIdsParticipatingInMission(state),
            allUAVIds: getUAVIdList(state),
            selectedUAVIds: getSelectedUAVIds(state),
          });
        },

        /* Transport options depend on whether we are preferring the secondary
         * comms channel and whether the panel is in broadcast mode */
        getTransportOptions(state) {
          return {
            channel: getPreferredCommunicationChannelIndex(state),
            broadcast: areFlightCommandsBroadcast(state),
          };
        },
      }),
      dispatch
    ),
  })
)(withTranslation()(LargeControlButtonGroup));
