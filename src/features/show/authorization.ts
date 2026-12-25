/**
 * @file The operator's authorization of the show start. Drones that may
 * refuse to take off from where they stand do not stop it, but the operator
 * has to know of them first.
 */

import { setCommandsAreBroadcast } from '~/features/mission/slice';
import { showConfirmationDialog } from '~/features/prompt/actions';
import type { PromptMessageLine } from '~/features/prompt/types';
import { isRtlsShowGateRefused } from '~/features/rtls/selectors';
import { getShowHeightProblems } from '~/features/show-height/selectors';
import { showNotification } from '~/features/snackbar/actions';
import { MessageSemantics } from '~/features/snackbar/types';
import i18n from '~/i18n';
import type { AppThunk, RootState } from '~/store/reducers';

import { isShowAuthorizedToStartLocally } from './selectors';
import { setShowAuthorization, synchronizeShowSettings } from './slice';

/** What the drones that stand wrong will do, and what to do about it. */
const describeConcerns = (state: RootState): PromptMessageLine[] =>
  getShowHeightProblems(state).flatMap(({ kind, uavIds, uncertainIds }) => {
    const willStay = uavIds.filter((id) => !uncertainIds.includes(id));
    const mayStay = uncertainIds;
    const lines: Array<[string[], string]> = [];
    if (kind === 'tooHigh') {
      lines.push(
        [
          willStay,
          i18n.t('show.authorizationCheck.tooHigh', { count: willStay.length }),
        ],
        [
          mayStay,
          i18n.t('show.authorizationCheck.tooHighUncertain', {
            count: mayStay.length,
          }),
        ]
      );
    } else if (kind === 'tooLow') {
      lines.push(
        [
          willStay,
          i18n.t('show.authorizationCheck.tooLow', { count: willStay.length }),
        ],
        [
          mayStay,
          i18n.t('show.authorizationCheck.tooLowUncertain', {
            count: mayStay.length,
          }),
        ]
      );
    }
    return lines.flatMap(([ids, text]) =>
      ids.length > 0 ? [{ subject: ids.join(', '), text }] : []
    );
  });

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
      showConfirmationDialog(concerns, {
        preferCancel: true,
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
