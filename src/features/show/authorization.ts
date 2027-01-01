/**
 * @file The operator's authorization of the show start. Drones that hold no
 * upload of the show as it is now, or that may refuse to take off from where
 * they stand, do not stop it, but the operator has to know of them first.
 */

import { setCommandsAreBroadcast } from '~/features/mission/slice';
import { showConfirmationDialog } from '~/features/prompt/actions';
import type { PromptMessageLine } from '~/features/prompt/types';
import { isRtlsShowGateRefused } from '~/features/rtls/selectors';
import {
  getHeldShowHeight,
  getShowHeightProblems,
  isShowHeightUsed,
  type ShowHeightProblem,
} from '~/features/show-height/selectors';
import { showNotification } from '~/features/snackbar/actions';
import { MessageSemantics } from '~/features/snackbar/types';
import {
  getItemsInUploadBacklog,
  getRunningUploadJobType,
  getUAVIdsWithoutCurrentShow,
  getUploadItemsBeingProcessed,
} from '~/features/upload/selectors';
import i18n from '~/i18n';
import type { AppThunk, RootState } from '~/store/reducers';

import { JOB_TYPE } from './constants';
import { isShowAuthorizedToStartLocally } from './selectors';
import { setShowAuthorization, synchronizeShowSettings } from './slice';

/** What the drones that are not ready will do, and what to do about it. */
const describeConcerns = (state: RootState): PromptMessageLine[] => {
  const notUploaded = getUAVIdsWithoutCurrentShow(state);
  const inUpload =
    getRunningUploadJobType(state) === JOB_TYPE
      ? [
          ...getUploadItemsBeingProcessed(state),
          ...getItemsInUploadBacklog(state),
        ]
      : [];
  const problems = getShowHeightProblems(state);
  // a drone with an old show may well take off: it checks its old height
  const outside = (wanted: ShowHeightProblem['kind'], isUncertain: boolean) =>
    problems
      .filter(({ kind }) => kind === wanted)
      .flatMap(({ uavIds, uncertainIds }) =>
        uavIds.filter((id) => uncertainIds.includes(id) === isUncertain)
      )
      .filter((id) => !notUploaded.includes(id));
  const withHeight =
    isShowHeightUsed(state) && getHeldShowHeight(state) !== undefined;
  const tooHigh = outside('tooHigh', false);
  const maybeTooHigh = outside('tooHigh', true);
  const tooLow = outside('tooLow', false);
  const maybeTooLow = outside('tooLow', true);

  const concerns: Array<[string[], string]> = [
    [
      notUploaded.filter((id) => !inUpload.includes(id)),
      withHeight
        ? i18n.t('show.authorizationCheck.oldShowAndHeight')
        : i18n.t('show.authorizationCheck.oldShow'),
    ],
    [
      notUploaded.filter((id) => inUpload.includes(id)),
      i18n.t('show.authorizationCheck.uploading'),
    ],
    [
      tooHigh,
      i18n.t('show.authorizationCheck.tooHigh', { count: tooHigh.length }),
    ],
    [
      maybeTooHigh,
      i18n.t('show.authorizationCheck.tooHighUncertain', {
        count: maybeTooHigh.length,
      }),
    ],
    [
      tooLow,
      i18n.t('show.authorizationCheck.tooLow', { count: tooLow.length }),
    ],
    [
      maybeTooLow,
      i18n.t('show.authorizationCheck.tooLowUncertain', {
        count: maybeTooLow.length,
      }),
    ],
  ];
  return concerns.flatMap(([uavIds, text]) =>
    uavIds.length > 0 ? [{ subject: uavIds.join(', '), text }] : []
  );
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
