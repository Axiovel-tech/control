import { createSelector } from '@reduxjs/toolkit';

import { getMissionMapping } from '~/features/mission/selectors';
import { JOB_TYPE } from '~/features/show/constants';
import { getGdmShowInfo } from '~/features/show/selectors';
import { aggregateUAVStatusesFromHistory } from '~/features/upload/utils';
import type { AppSelector, RootState } from '~/store/reducers';

import type { ShowRTHDialogState } from './slice';

export const selectShowRTHDialog: AppSelector<ShowRTHDialogState> = (state) =>
  state.dialogs.showRTH;

/**
 * No plan in the loaded show means immediate regular RTH. A plan with no
 * confirmed upload instead requires an explicit choice of regular RTH.
 * Show upload history invalidates drones whose slot assignment changes.
 */
export const selectShowRTHPlanHolders = createSelector(
  getGdmShowInfo,
  getMissionMapping,
  (state: RootState) => state.upload.history[JOB_TYPE],
  (gdm, mapping, history): string[] | undefined => {
    if (!gdm?.drones.some((drone) => drone.hasRTHPlan)) {
      return undefined;
    }

    const uploaded = aggregateUAVStatusesFromHistory(
      history,
      (status) => status === 'success'
    );
    return mapping.filter((id, index): id is string => {
      const drone = gdm.drones[index];
      return (
        id !== null &&
        uploaded[id] &&
        drone?.certified &&
        drone.hasRTHPlan === true
      );
    });
  }
);
