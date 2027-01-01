/**
 * @file
 * The single applicaiton-wide message hub that other objects can use to
 * send messages to the connected Axio Server.
 */

import isEmpty from 'lodash-es/isEmpty';
import { batch } from 'react-redux';

import { handleDebugRequest } from './debugging';

import MessageHub from './flockwave/messages';

import { handleBeaconInformationMessage } from './model/beacons';
import { handleClockInformationMessage } from './model/clocks';
import {
  handleConnectionDeletionMessage,
  handleConnectionInformationMessage,
} from './model/connections';
import { handleObjectDeletionMessage } from './model/objects';

import {
  handleRtlsInformationMessage,
  handleRtlsOtaMessage,
  handleRtlsPositionMessage,
  handleRtlsStatsMessage,
} from './features/rtls/handlers';
import { handleRtlsSurveyMessage } from './features/rtls/survey';
import { parseShowAudioStatus } from './features/show-audio/messages';
import { setShowAudioServerStatus } from './features/show-audio/slice';
import { serverShowSettingsActions } from './features/show/server-settings';

import { batchAddInboundMessages } from './features/messages/slice';
import { handleFirmwareUpdateMessage } from './features/firmware-update/handlers';
import { showError, showNotification } from './features/snackbar/actions';
import { semanticsFromSeverity } from './features/snackbar/utils';

import flock from './flock';
import store from './store';

const { dispatch, getState } = store;

/**
 * The single application-wide message hub that other objects can use to
 * send messages to the connected Axio Server.
 *
 * Note that you need to connect the hub to a Socket.IO socket first before
 * using it.
 *
 * @type {MessageHub}
 */
const messageHub = new MessageHub();

/* eslint-disable object-shorthand */
messageHub.registerNotificationHandlers({
  'BCN-INF': (message) =>
    handleBeaconInformationMessage(message.body, dispatch, getState),
  'CLK-INF': (message) => handleClockInformationMessage(message.body, dispatch),
  'CONN-DEL': (message) =>
    handleConnectionDeletionMessage(message.body, dispatch),
  'CONN-INF': (message) =>
    handleConnectionInformationMessage(message.body, dispatch),
  'OBJ-DEL': (message) => handleObjectDeletionMessage(message.body, dispatch),
  'SYS-CLOSE': (message) => {
    if (message.body && message.body.reason) {
      showError(message.body.reason);
    }
  },
  'SYS-MSG': (message) => {
    if (Array.isArray(message?.body?.items)) {
      batch(() => {
        const fromUAV = [];

        for (const item of message.body.items) {
          if (isEmpty(item.sender)) {
            // This message came directly from the server so we show it as a
            // notification
            showNotification({
              message: item.message,
              semantics: semanticsFromSeverity(
                (item.severity ?? '').toLowerCase()
              ),
            });
          } else {
            // This message probably came from a UAV so let's add it to the
            // list of messages received from the UAV
            fromUAV.push({
              message: item.message,
              uavId: item.sender,
              severity: item.severity,
            });
          }
        }

        dispatch(batchAddInboundMessages(fromUAV));
      });
    }
  },
  'UAV-INF': (message) =>
    flock.handleUAVInformationMessage(message.body, dispatch),
  'X-DBG-REQ': (message) =>
    handleDebugRequest(message.body, messageHub.execute.sendDebugMessage),
  'X-AP-OTA': (message) => handleFirmwareUpdateMessage(message.body, dispatch),
  'X-RTLS-INF': (message) =>
    handleRtlsInformationMessage(message.body, dispatch),
  'X-RTLS-OTA': (message) => handleRtlsOtaMessage(message.body, dispatch),
  'X-RTLS-POS': (message) => handleRtlsPositionMessage(message.body, dispatch),
  'X-RTLS-STATS': (message) => handleRtlsStatsMessage(message.body, dispatch),
  'X-RTLS-SURVEY': (message) => handleRtlsSurveyMessage(message.body, dispatch),
  'X-SHOW-AUDIO-INF': (message) =>
    dispatch(setShowAudioServerStatus(parseShowAudioStatus(message.body))),
  // Apply the broadcast directly. A pull here could block an operator's push.
  'X-SHOW-CFG': (message) => {
    batch(() => {
      for (const action of serverShowSettingsActions(
        message.body?.configuration
      )) {
        dispatch(action);
      }
    });
  },
});
/* eslint-enable object-shorthand */

export default messageHub;
