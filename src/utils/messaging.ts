/**
 * @file Utility file for sharing messaging related code between components.
 */

import type { TransportOptions } from '@skybrush/flockwave-spec';
import type React from 'react';
import countBy from 'lodash-es/countBy';
import isError from 'lodash-es/isError';
import isNil from 'lodash-es/isNil';
import mapValues from 'lodash-es/mapValues';
import values from 'lodash-es/values';

import { UAV_SIGNAL_DURATION } from '~/features/settings/constants';
import { showNotification } from '~/features/snackbar/actions';
import { MessageSemantics } from '~/features/snackbar/types';
import { confirmDroneCommand } from '~/features/uav-control/confirm';
import type { StartAsyncOperationOptions } from '~/flockwave/messages';
import i18n from '~/i18n';
import messageHub from '~/message-hub';
import type { GPSPosition } from '~/model/geography';
import store from '~/store';
import type { AppDispatch, AppSelector, AppThunk } from '~/store/reducers';

import handleError from '~/error-handling';
import makeLogger from './logging';

const logger = makeLogger('messaging');

/** At most this many drone IDs are named for one failure reason */
const MAX_IDS_PER_REASON = 8;

/** Failure reasons longer than this are cut */
const MAX_REASON_LENGTH = 160;

/** Failure messages stay on screen this long, so the names can be read */
const FAILURE_NOTIFICATION_TIMEOUT_MS = 15_000;

/**
 * Names the drones a command failed for, grouped by the reason the server
 * gave, e.g. `07, 12 (Hold sent, but the drone is in LOITER, not BRAKE)`.
 */
export const describeCommandFailures = (
  responseMap: Record<string, unknown>
): string => {
  const idsByReason = new Map<string, string[]>();
  for (const [uavId, response] of Object.entries(responseMap)) {
    if (isError(response)) {
      const reason =
        response.message.length > MAX_REASON_LENGTH
          ? `${response.message.slice(0, MAX_REASON_LENGTH - 1)}…`
          : response.message;
      const ids = idsByReason.get(reason) ?? [];
      ids.push(uavId);
      idsByReason.set(reason, ids);
    }
  }

  return [...idsByReason.entries()]
    .map(([reason, ids]) => {
      // Object keys come back with integer-like IDs first ("10" before "07")
      ids.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      const named = ids.slice(0, MAX_IDS_PER_REASON).join(', ');
      const listed =
        ids.length > MAX_IDS_PER_REASON
          ? i18n.t('droneCommand.result.andMore', {
              ids: named,
              count: ids.length - MAX_IDS_PER_REASON,
            })
          : named;
      return reason ? `${listed} (${reason})` : listed;
    })
    .join('; ');
};

const processResponses = (
  commandName: string,
  responseMap: Record<string, unknown>,
  {
    reportSuccess = true,
    reportFailure = true,
  }: { reportSuccess?: boolean; reportFailure?: boolean } = {}
) => {
  const responses = values(responseMap);

  const errorCounts = countBy(responses, isError);
  const numberOfFailures = errorCounts.true || 0;
  const numberOfSuccesses = responses.length - numberOfFailures;

  let message;
  let semantics;
  let timeout;

  if (numberOfFailures && reportFailure) {
    semantics = MessageSemantics.ERROR;
    timeout = FAILURE_NOTIFICATION_TIMEOUT_MS;
    message = i18n.t('droneCommand.result.failedFor', {
      command: commandName,
      failed: numberOfFailures,
      total: responses.length,
      details: describeCommandFailures(responseMap),
    });
  } else if (reportSuccess) {
    semantics = MessageSemantics.SUCCESS;
    if (numberOfSuccesses > 1) {
      message = `${commandName} sent for ${numberOfSuccesses} UAVs`;
    } else if (numberOfSuccesses) {
      message = `${commandName} sent successfully`;
    }
  }

  if (message) {
    showNotification({
      message,
      semantics,
      timeout,
    });
  }
};

type MassOperationOptions<T = unknown, U = unknown> = {
  type: string;
  name: string;
  mapper?: (args: T) => U;
  reportFailure?: boolean;
  reportSuccess?: boolean;

  /**
   * Whether the command says nothing when it has no drones to go to. Only for
   * light signals; a flight command addressed to nobody says so.
   */
  silentWithoutTargets?: boolean;

  /**
   * How the operator confirms the command before it is sent. `none` is for
   * light signals and for the abort commands, Hold and Land, which must take
   * one click; `label` and `warning` are i18n keys.
   */
  confirmation: 'none' | { label: string; warning?: string };
};

/** How the operator invoked a command */
export type CommandInvocation = {
  /**
   * The operator already confirmed it in place, with a second click on a
   * fleet-wide button, so no dialog asks again.
   */
  confirmedInPlace?: boolean;
};

function performMassOperation<T, U>(
  {
    type,
    name,
    mapper = undefined,
    reportFailure = true,
    reportSuccess = true,
    silentWithoutTargets = false,
    confirmation,
  }: MassOperationOptions<T, U>,
  responseHandlerOptions?: StartAsyncOperationOptions
) {
  return async (
    uavs: string[],
    args: T & { transport?: TransportOptions | undefined },
    { confirmedInPlace = false }: CommandInvocation = {}
  ) => {
    try {
      const finalArgs = mapper ? mapper(args) : args;
      const transport = (finalArgs as { transport?: TransportOptions })
        ?.transport;
      const isBroadcast = Boolean(transport?.broadcast);

      // With `ignoreIds` the server broadcasts whatever the list says;
      // otherwise an empty list reaches nobody, which the operator must see.
      if (uavs.length === 0 && !transport?.ignoreIds) {
        if (!silentWithoutTargets) {
          showNotification({
            message: isBroadcast
              ? i18n.t('droneCommand.noTargets.broadcast', { command: name })
              : i18n.t('droneCommand.noTargets.selection', { command: name }),
            semantics: MessageSemantics.WARNING,
          });
        }

        return;
      }

      if (confirmation !== 'none' && !confirmedInPlace) {
        const confirmed = await (store.dispatch as AppDispatch)(
          confirmDroneCommand({
            /* i18next-extract-disable-next-line */
            command: i18n.t(confirmation.label),
            uavIds: uavs,
            broadcast: isBroadcast,
            /* i18next-extract-disable-next-line */
            warning: confirmation.warning && i18n.t(confirmation.warning),
          })
        );

        if (!confirmed) {
          return;
        }
      }

      const responses = await messageHub.startAsyncOperation(
        {
          type,
          ids: uavs,
          ...finalArgs,
        },
        responseHandlerOptions
      );
      processResponses(name, responses, { reportFailure, reportSuccess });
    } catch (error) {
      console.error(error);
      logger.error(`${name}: ${String(error)}`);
    }
  };
}

export const flashLightOnUAVs = performMassOperation({
  type: 'UAV-SIGNAL',
  name: 'Light signal command',
  mapper: (options: { duration?: number }) => ({
    signals: ['light'],
    duration: 5000,
    ...options,
  }),
  reportSuccess: false,
  silentWithoutTargets: true,

  // Light signals are harmless so skip any confirmation dialogs
  confirmation: 'none',
});

export const flashLightOnUAVsAndHideFailures = performMassOperation({
  type: 'UAV-SIGNAL',
  name: 'Light signal command',
  mapper: (options: { duration?: number }) => ({
    signals: ['light'],
    duration: UAV_SIGNAL_DURATION * 1000,
    ...options,
  }),
  reportSuccess: false,
  reportFailure: false,
  silentWithoutTargets: true,

  // Light signals are harmless so skip any confirmation dialogs
  confirmation: 'none',
});

export const takeoffUAVs = performMassOperation({
  type: 'UAV-TAKEOFF',
  name: 'Takeoff command',
  confirmation: {
    label: 'general.commands.takeoff',
    warning: 'droneCommand.warning.takeoff',
  },
});

// Hold and Land are the abort commands: one click, no dialog. A mistaken one
// is safe (the drones stop or land), and a dialog would slow the abort down.
// Fleet-wide, the buttons ask for a second click in place instead.
export const landUAVs = performMassOperation({
  type: 'UAV-LAND',
  name: 'Landing command',
  confirmation: 'none',
});

export const positionHoldUAVs = performMassOperation({
  type: 'UAV-HOVER',
  name: 'Position hold command',
  confirmation: 'none',
});

export const returnToHomeUAVs = performMassOperation({
  type: 'UAV-RTH',
  name: 'Return to home command',
  confirmation: {
    label: 'general.commands.returnToHome',
    warning: 'droneCommand.warning.returnToHome',
  },
});

export const shutdownUAVs = performMassOperation({
  type: 'UAV-HALT',
  name: 'Stop motors command',
  confirmation: {
    label: 'general.commands.stopMotors',
    warning: 'droneCommand.warning.stopMotors',
  },
});

export const resetUAVs = performMassOperation({
  type: 'UAV-RST',
  name: 'Reset command',
  confirmation: { label: 'general.commands.reboot' },
});

export const setColorOnUAVs = performMassOperation({
  type: 'OBJ-CMD',
  name: 'Set color command',
  mapper: (options: { color: string }) => ({
    command: 'color',
    args: [options.color],
  }),
  reportSuccess: false,
  silentWithoutTargets: true,

  // Light signals are harmless so skip any confirmation dialogs
  confirmation: 'none',
});

export const turnOffColorOverrideOnUAVs = performMassOperation({
  type: 'OBJ-CMD',
  name: 'Set color command',
  mapper: () => ({
    command: 'color',
    args: ['off'],
  }),
  reportSuccess: false,
  silentWithoutTargets: true,

  // Light signals are harmless so skip any confirmation dialogs
  confirmation: 'none',
});

type MoveUAVsLowLevelOptions = {
  target: GPSPosition;
};

const FLY_TO_CONFIRMATION = {
  label: 'mapContextMenu.flyHere',
} as const;

const moveUAVsLowLevelOptions = {
  type: 'UAV-FLY',
  name: 'Fly to target command',
  mapper: ({ target }: MoveUAVsLowLevelOptions) => ({
    target: [
      Math.round(target.lat * 1e7),
      Math.round(target.lon * 1e7),
      isNil(target.amsl) ? null : Math.round(target.amsl * 1e3),
      isNil(target.ahl) ? null : Math.round(target.ahl * 1e3),
      isNil(target.agl) ? null : Math.round(target.agl * 1e3),
    ],
  }),
};

const moveUAVsLowLevel = performMassOperation({
  ...moveUAVsLowLevelOptions,
  confirmation: FLY_TO_CONFIRMATION,
});

// Only for moveUAVsToOwnTargets(), which confirms all its drones at once first
const moveUAVsLowLevelAfterConfirmation = performMassOperation({
  ...moveUAVsLowLevelOptions,
  confirmation: 'none',
});

const toMoveUAVsLowLevelOptions = (
  target: GPSPosition
): MoveUAVsLowLevelOptions => {
  if (isNil(target)) {
    throw new Error('No target given in arguments');
  }

  const { lat, lon, amsl, ahl, agl } = target;

  if (!isNil(amsl) && !isNil(ahl) && !isNil(agl)) {
    throw new Error('only one of AMSL, AHL and AGL may be given');
  }

  if (!isNil(amsl)) {
    return { target: { lat, lon, amsl } };
  } else if (!isNil(ahl)) {
    return { target: { lat, lon, ahl } };
  } else if (!isNil(agl)) {
    return { target: { lat, lon, agl } };
  } else {
    return { target: { lat, lon } };
  }
};

export const moveUAVs = (
  uavIds: string[],
  { target }: { target: GPSPosition }
) => moveUAVsLowLevel(uavIds, toMoveUAVsLowLevelOptions(target));

/**
 * Sends each drone to its own target, after one confirmation that names them
 * all (one dialog per drone would replace each other).
 */
export const moveUAVsToOwnTargets = async (
  targets: Array<[string, GPSPosition]>
) => {
  if (targets.length === 0) {
    return;
  }

  const confirmed = await (store.dispatch as AppDispatch)(
    confirmDroneCommand({
      /* i18next-extract-disable-next-line */
      command: i18n.t(FLY_TO_CONFIRMATION.label),
      uavIds: targets.map(([uavId]) => uavId),
    })
  );

  if (confirmed) {
    await Promise.all(
      targets.map(([uavId, target]) =>
        moveUAVsLowLevelAfterConfirmation(
          [uavId],
          toMoveUAVsLowLevelOptions(target)
        )
      )
    );
  }
};

export const turnMotorsOffForUAVs = performMassOperation({
  type: 'UAV-MOTOR',
  name: 'Motor off command',
  mapper: (options: { force?: boolean } = {}) => ({
    ...options,
    start: false,
  }),
  confirmation: {
    label: 'UAVOpButtonGrp.disarmMotors',
    warning: 'droneCommand.warning.disarm',
  },
});

export const turnMotorsOnForUAVs = performMassOperation({
  type: 'UAV-MOTOR',
  name: 'Motor on command',
  mapper: (options: { force?: boolean } = {}) => ({
    ...options,
    start: true,
  }),
  confirmation: {
    label: 'UAVOpButtonGrp.armMotors',
    warning: 'droneCommand.warning.arm',
  },
});

type OperationHandler<T extends object = object> = (
  uavs: string[],
  args: T & { transport?: TransportOptions },
  invocation?: CommandInvocation
) => Promise<void>;

// moveUAVs() and setColor() are not in this map because they require extra args
const OPERATION_MAP: Record<string, OperationHandler<object>> = {
  flashLight: flashLightOnUAVs,
  holdPosition: positionHoldUAVs,
  land: landUAVs,
  reset: resetUAVs,
  returnToHome: returnToHomeUAVs,
  shutdown: shutdownUAVs,
  takeOff: takeoffUAVs,
  turnMotorsOff: turnMotorsOffForUAVs,
  turnMotorsOn: turnMotorsOnForUAVs,
};

/**
 * Creates a Redux thunk that can be used to dispatch a command to UAVs.
 */
export function createUAVOperationThunk<T extends object>(
  func: OperationHandler<T>,
  {
    getTargetedUAVIds,
    getTransportOptions,
  }: {
    getTargetedUAVIds: AppSelector<string[]>;
    getTransportOptions?: AppSelector<TransportOptions>;
  }
) {
  if (typeof getTargetedUAVIds !== 'function') {
    throw new TypeError('getTargetedUAVIds() must be a function');
  }

  return (args?: Parameters<typeof func>[1]): AppThunk =>
    (_dispatch, getState) => {
      const state = getState();
      const uavIds = getTargetedUAVIds(state);
      const options: Parameters<typeof func>[1] & {
        transport?: TransportOptions;
      } = { ...(args ?? {}) } as any as Parameters<typeof func>[1];

      if (getTransportOptions) {
        options.transport = getTransportOptions(state);

        if (options.transport?.channel === 0) {
          // Work around a bug in older versions of Skybrush Server (2.1.0 and
          // before) where virtual UAVs did not accept a channel index
          delete options.transport.channel;
        }
      }

      func(uavIds, options).catch(handleError);
    };
}

/**
 * Creates Redux thunks that can be used to dispatch commands to UAVs.
 *
 * @param getTargetedUAVIds  a selector that is invoked with the current
 *        Redux state and that must return the list of UAV IDs that the command
 *        will be targeted to
 * @param getTransportOptions  an optional selector that is invoked with
 *        the current Redux state and that must return a transport options object
 *        with keys `channel` and `broadcast` to describe how the commands should
 *        be sent to the UAVs (on which channel and whether to be sent in
 *        broadcast mode)
 * @returns  an object mapping UAV operation names from the `OPERATION_MAP`
 *           keys to the corresponding Redux thunks that can be dispatched
 */
export function createUAVOperationThunks({
  getTargetedUAVIds,
  getTransportOptions,
}: {
  getTargetedUAVIds: AppSelector<string[]>;
  getTransportOptions?: AppSelector<TransportOptions>;
}) {
  return mapValues(
    OPERATION_MAP,
    // Bound straight to a button's onClick, the thunk gets the click event,
    // which never counts as confirmed in place
    (func) =>
      (invocation?: CommandInvocation | React.SyntheticEvent): AppThunk =>
      (_dispatch, getState) => {
        const state = getState();
        const uavIds = getTargetedUAVIds(state);
        const options: { transport?: TransportOptions } = {};

        if (getTransportOptions) {
          options.transport = getTransportOptions(state);

          if (options.transport?.channel === 0) {
            // Work around a bug in older versions of Skybrush Server (2.1.0 and
            // before) where virtual UAVs did not accept a channel index
            delete options.transport.channel;
          }
        }

        func(uavIds, options, {
          confirmedInPlace:
            invocation !== undefined &&
            'confirmedInPlace' in invocation &&
            invocation.confirmedInPlace === true,
        }).catch(handleError);
      }
  );
}
