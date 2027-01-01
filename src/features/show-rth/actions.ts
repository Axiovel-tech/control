import { errorToString } from '~/error-handling';
import { areFlightCommandsBroadcast } from '~/features/mission/selectors';
import { getSelectedUAVIds } from '~/features/uavs/selectors';
import messageHub from '~/message-hub';
import type { AppThunk } from '~/store/reducers';

import {
  getInitialShowRTHSelection,
  getShowRTHTarget,
  type ShowRTHSelection,
} from './selection';
import { selectShowRTHDialog, selectShowRTHPlanHolders } from './selectors';
import {
  openShowRTHDialog,
  setShowRTHStatus,
  type ShowRTHStatus,
} from './slice';

/**
 * Handles the RTH button.
 *
 * When drones hold a certified `.gdm` RTH plan, opens the dialog that selects
 * which of them return. Otherwise calls `fallback`, which is the RTH command
 * of a show without such a plan (every `.skyc` show).
 */
export const requestReturnToHome =
  (fallback: () => void): AppThunk =>
  (dispatch, getState) => {
    const state = getState();
    const planHolders = selectShowRTHPlanHolders(state);
    if (planHolders === undefined) {
      fallback();
      return;
    }

    dispatch(
      openShowRTHDialog({
        planHolders,
        initialSelection: getInitialShowRTHSelection({
          broadcast: areFlightCommandsBroadcast(state),
          planHolders,
          selectedUAVIds: getSelectedUAVIds(state),
        }),
      })
    );
  };

/**
 * Sends the selected drones home along their certified RTH paths.
 */
export const sendShowRTH =
  (selection: ShowRTHSelection): AppThunk<Promise<void>> =>
  async (dispatch, getState) => {
    const { planHolders } = selectShowRTHDialog(getState());
    const target = getShowRTHTarget(selection, planHolders);
    if (target === undefined) {
      return;
    }

    const sending: ShowRTHStatus = { state: 'sending' };
    dispatch(setShowRTHStatus(sending));

    let result: ShowRTHStatus;
    try {
      const outcome = await messageHub.execute.startShowRTH(target);
      result = { state: 'sent', ...outcome };
    } catch (error) {
      result = { state: 'error', error: errorToString(error) };
    }

    // The operator may have closed or reopened the dialog in the meantime; a
    // late result must not block the new request.
    if (selectShowRTHDialog(getState()).status === sending) {
      dispatch(setShowRTHStatus(result));
    }
  };
