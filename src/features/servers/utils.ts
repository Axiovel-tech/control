import { type Draft, type PayloadAction } from '@reduxjs/toolkit';

import { type ServersSliceState } from './slice';
import { type ServerParameters } from './types';

/** The features a server announces in its answer to SYS-VER. */
const ANNOUNCED_FEATURES = ['show_height_reference'];

/**
 * Which of these features a server has, by the `features` member of its
 * answer. An older server sends none and has none of them.
 */
export const readAnnouncedFeatures = (
  features: unknown
): Array<{ name: string; data: boolean }> =>
  ANNOUNCED_FEATURES.map((name) => ({
    name,
    data: Array.isArray(features) && features.includes(name),
  }));

/**
 * Helper function to handle the common parts of `addDetectedServer()` and
 * `addInferredServer()` in the action list.
 */
export function addServer(
  state: Draft<ServersSliceState>,
  type: ServerParameters['type'],
  action: PayloadAction<Omit<ServerParameters, 'id' | 'type'>>
): void {
  const { hostName, label, port, protocol } = action.payload;
  const key = `${hostName}:${port}:${type}:${protocol}`;
  const item = { id: key, hostName, label, port, protocol, type };

  (action as Record<string, unknown>)['key'] = key;

  if (state.detected.byId[key] === undefined) {
    // Server not seen yet; add it to the end
    (action as Record<string, unknown>)['wasAdded'] = true;
    state.detected.order.push(key);
  } else {
    (action as Record<string, unknown>)['wasAdded'] = false;
  }

  state.detected.byId[key] = item;
}
