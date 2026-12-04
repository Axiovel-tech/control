import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import type { SxProps } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { connect } from 'react-redux';

import { StatusLight } from '@skybrush/mui-components';

import { Status } from '~/components/semantics';
import { setCommandsAreBroadcast } from '~/features/mission/slice';
import { isRtlsShowGateRefused } from '~/features/rtls/selectors';
import { showNotification } from '~/features/snackbar/actions';
import { MessageSemantics } from '~/features/snackbar/types';
import i18n from '~/i18n';
import { confirmShowAuthorization } from '~/features/show/confirm';
import {
  countUAVsTakingOffAutomatically,
  isShowAuthorizedToStartLocally,
} from '~/features/show/selectors';
import {
  setShowAuthorization,
  synchronizeShowSettings,
} from '~/features/show/slice';
import { getSetupStageStatuses } from '~/features/show/stages';
import type { AppDispatch, RootState } from '~/store/reducers';

const buttonStyle: SxProps<typeof ListItemButton> = {
  '&.Mui-selected': {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
};

type Props = Readonly<{
  isAuthorized: boolean;
  numUAVsTakingOffAutomatically: number;
  status: Status;
}>;

/**
 * Button that allows the user to express her explicit consent to starting the
 * drone show. Such an authorization is needed even if the show is set to start
 * in automatic mode.
 */
const AuthorizationButton = ({
  isAuthorized,
  numUAVsTakingOffAutomatically,
  status,
  ...rest
}: Props) => {
  const { t } = useTranslation();

  return (
    <ListItem disablePadding>
      <ListItemButton
        /* disabled={!isAuthorized && status === Status.OFF} */
        data-testid='show-control.authorize'
        selected={isAuthorized}
        sx={buttonStyle}
        {...rest}
      >
        <StatusLight
          status={
            isAuthorized && status === Status.OFF ? Status.SKIPPED : status
          }
        />
        <ListItemText
          disableTypography
          primary={
            <Typography variant='button'>
              {isAuthorized
                ? t('show.authorized')
                : t('show.authorizeTheStart')}
            </Typography>
          }
          secondary={
            <Typography variant='body2' color='textSecondary'>
              {isAuthorized
                ? numUAVsTakingOffAutomatically <= 0
                  ? t('show.revokeAuthorization')
                  : numUAVsTakingOffAutomatically === 1
                    ? t('show.takeOffOne')
                    : t('show.takeOffMore', {
                        quantity: numUAVsTakingOffAutomatically,
                      })
                : t('show.authorizationReq')}
            </Typography>
          }
        />
      </ListItemButton>
    </ListItem>
  );
};

export default connect(
  // mapStateToProps
  (state: RootState) => ({
    isAuthorized: isShowAuthorizedToStartLocally(state),
    numUAVsTakingOffAutomatically: countUAVsTakingOffAutomatically(state),
    status: getSetupStageStatuses(state).authorization,
  }),
  // mapDispatchToProps
  {
    onClick: () => async (dispatch: AppDispatch, getState: () => RootState) => {
      const state = getState();
      const newAuthorizationState = !isShowAuthorizedToStartLocally(state);
      if (newAuthorizationState && isRtlsShowGateRefused(state)) {
        // the server refuses a new authorization until the anchors are locked
        showNotification({
          message: i18n.t('rtlsAnchorLock.step.lockFirst'),
          semantics: MessageSemantics.WARNING,
        });
        return;
      }
      // Revoking needs no confirmation: drones that have not taken off yet
      // stop, and a show that has started ignores it
      if (
        newAuthorizationState &&
        !(await dispatch(
          confirmShowAuthorization(i18n.t('droneCommand.authorizeStart'))
        ))
      ) {
        return;
      }
      dispatch(setShowAuthorization(newAuthorizationState));
      dispatch(synchronizeShowSettings('toServer'));
      if (newAuthorizationState) {
        dispatch(setCommandsAreBroadcast(true));
      }
    },
  }
)(AuthorizationButton);
