/**
 * @file The one confirmation step that every operator command to drones goes
 * through before it is sent: buttons, menus, keyboard shortcuts, the console
 * and the show authorization. No setting turns it off.
 */

import { showConfirmationDialog } from '~/features/prompt/actions';
import i18n from '~/i18n';
import type { AppThunk } from '~/store/reducers';

/**
 * How a command is confirmed. `urgent` is for the abort commands (hold,
 * land): the confirm button has the focus, so a second click or Enter sends
 * it. `deliberate` focuses Cancel, so Enter does not send it.
 */
export type DroneCommandUrgency = 'urgent' | 'deliberate';

export type DroneCommandConfirmation = {
  /** The command as the operator knows it, e.g. "Land" (already translated) */
  command: string;

  /** The IDs of the drones the command is addressed to */
  uavIds: readonly string[];

  /** Whether the command goes by broadcast to every drone on the network */
  broadcast?: boolean;

  urgency: DroneCommandUrgency;

  /** What the command does that its name does not say (already translated) */
  warning?: string;
};

/**
 * Describes the drones a command reaches. A broadcast reaches every drone on
 * the network, not only the ones Control lists, so it says so.
 */
export const describeDroneCommandTargets = (
  uavIds: readonly string[],
  broadcast: boolean
): string =>
  broadcast
    ? i18n.t('droneCommand.targets.broadcast', { count: uavIds.length })
    : i18n.t('droneCommand.targets.ids', {
        count: uavIds.length,
        ids: uavIds.join(', '),
      });

/**
 * Asks the operator to confirm a command to drones; resolves to whether to
 * send it. Escape, Cancel or another dialog replacing this one all mean no.
 */
export const confirmDroneCommand =
  ({
    command,
    uavIds,
    broadcast = false,
    urgency,
    warning,
  }: DroneCommandConfirmation): AppThunk<Promise<boolean>> =>
  async (dispatch) => {
    const targets = describeDroneCommandTargets(uavIds, broadcast);
    const message = i18n.t('droneCommand.confirm.message', {
      command,
      targets,
    });
    const response = await dispatch(
      showConfirmationDialog(warning ? `${message} ${warning}` : message, {
        title: i18n.t('droneCommand.confirm.title', { command }),
        submitButtonLabel: command,
        autoFocusButton: urgency === 'urgent' ? 'submit' : 'cancel',
      })
    );
    return Boolean(response?.confirmed);
  };

/** Console commands that answer with any arguments and change nothing */
const CONSOLE_QUERIES = new Set(['echo', 'version', 'yo']);

/**
 * Whether a parsed console command only reads from the drone: `mode` and
 * `param NAME` without a value. Every other console command is confirmed.
 */
export const isConsoleQuery = (command: string, args: readonly string[]) =>
  CONSOLE_QUERIES.has(command) ||
  (command === 'mode' && args.length === 0) ||
  (command === 'param' &&
    args.length === 1 &&
    args[0]?.includes('=') === false);
