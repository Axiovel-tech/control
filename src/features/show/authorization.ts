/**
 * @file The operator's authorization of the show start. Drones that hold no
 * upload of the show as it is now, or that will refuse to take off from where
 * they stand, do not stop it, but the operator has to know of them first.
 */

import { setCommandsAreBroadcast } from '~/features/mission/slice';
import { showConfirmationDialog } from '~/features/prompt/actions';
import { isRtlsShowGateRefused } from '~/features/rtls/selectors';
import { getShowHeightProblems } from '~/features/show-height/selectors';
import { showNotification } from '~/features/snackbar/actions';
import { MessageSemantics } from '~/features/snackbar/types';
import { getUAVIdsWithoutCurrentShow } from '~/features/upload/selectors';
import i18n from '~/i18n';
import type { AppThunk, RootState } from '~/store/reducers';

import { isShowAuthorizedToStartLocally } from './selectors';
import { setShowAuthorization, synchronizeShowSettings } from './slice';

/** What is wrong with the drones, one line each. */
const describeConcerns = (state: RootState): string[] => {
  const notUploaded = getUAVIdsWithoutCurrentShow(state);
  return [
    ...(notUploaded.length > 0
      ? [
          i18n.t('show.authorizationCheck.notUploaded', {
            drones: notUploaded.join(', '),
          }),
        ]
      : []),
    ...getShowHeightProblems(state)
      .filter(({ kind }) => kind !== 'unchecked')
      .map(({ kind, uavIds }) =>
        i18n.t(`showHeight.problem.${kind}`, { drones: uavIds.join(', ') })
      ),
  ];
};

/**
 * Whether the operator wants to authorize the start. Asks only when there is
 * something to say of the drones.
 */
export const confirmAuthorization =
  (): AppThunk<Promise<boolean>> => async (dispatch, getState) => {
    const concerns = describeConcerns(getState());
    if (concerns.length === 0) {
      return true;
    }
    const response = await dispatch(
      showConfirmationDialog(concerns.join('\n'), {
        focusCancel: true,
        submitButtonLabel: i18n.t('show.authorizationCheck.authorizeAnyway'),
        title: i18n.t('show.authorizationCheck.title'),
      })
    );
    return Boolean(response?.confirmed);
  };

/** Authorizes the start, or withdraws the authorization, which never asks. */
export const toggleShowAuthorization =
  (): AppThunk<Promise<void>> => async (dispatch, getState) => {
    const authorize = !isShowAuthorizedToStartLocally(getState());
    if (authorize) {
      if (isRtlsShowGateRefused(getState())) {
        // the server refuses a new authorization until the anchors are locked
        showNotification({
          message: i18n.t('rtlsAnchorLock.step.lockFirst'),
          semantics: MessageSemantics.WARNING,
        });
        return;
      }
      if (!(await dispatch(confirmAuthorization()))) {
        return;
      }
    }
    dispatch(setShowAuthorization(authorize));
    dispatch(synchronizeShowSettings('toServer'));
    if (authorize) {
      dispatch(setCommandsAreBroadcast(true));
    }
  };
