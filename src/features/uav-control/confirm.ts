/**
 * @file The confirmation dialog that operator commands to drones go through
 * before they are sent: buttons, menus and the console. No keyboard shortcut
 * sends a command, and no setting turns the dialog off. Hold and Land skip it
 * (one click aborts), fleet-wide stop buttons confirm with a second click in
 * place instead (`two-click.ts`), and authorizing a show asks nothing.
 */

import { showConfirmationDialog } from '~/features/prompt/actions';
import i18n from '~/i18n';
import type { AppThunk } from '~/store/reducers';

export type DroneCommandConfirmation = {
  /** The command as the operator knows it, e.g. "Land" (already translated) */
  command: string;

  /** The IDs of the drones the command is addressed to */
  uavIds: readonly string[];

  /** Whether the command goes by broadcast to every drone on the network */
  broadcast?: boolean;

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
 * send it. Cancel has the focus, so Enter does not send it. Escape, Cancel or
 * another dialog replacing this one all mean no.
 */
export const confirmDroneCommand =
  ({
    command,
    uavIds,
    broadcast = false,
    warning,
  }: DroneCommandConfirmation): AppThunk<Promise<boolean>> =>
  async (dispatch) => {
    const targets = describeDroneCommandTargets(uavIds, broadcast);
    const message = warning
      ? i18n.t('droneCommand.confirm.messageWithWarning', {
          command,
          targets,
          warning,
        })
      : i18n.t('droneCommand.confirm.message', { command, targets });
    const response = await dispatch(
      showConfirmationDialog(message, {
        title: i18n.t('droneCommand.confirm.title', { command }),
        submitButtonLabel: command,
        autoFocusButton: 'cancel',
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
