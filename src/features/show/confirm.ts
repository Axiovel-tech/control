/**
 * @file Confirmation of the show settings that let drones take off.
 */

import { getUAVIdsParticipatingInMission } from '~/features/mission/selectors';
import { confirmDroneCommand } from '~/features/uav-control/confirm';
import i18n from '~/i18n';
import type { AppThunk } from '~/store/reducers';

/**
 * Asks the operator to confirm an authorized show start. The show
 * configuration goes by broadcast to every drone on the network.
 *
 * @param command  what the operator is doing, already translated
 */
export const confirmShowAuthorization =
  (command: string): AppThunk<Promise<boolean>> =>
  (dispatch, getState) =>
    dispatch(
      confirmDroneCommand({
        command,
        uavIds: getUAVIdsParticipatingInMission(getState()),
        broadcast: true,
        urgency: 'deliberate',
        warning: i18n.t('droneCommand.warning.authorizeStart'),
      })
    );
