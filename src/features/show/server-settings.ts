import type { DroneShowConfiguration } from '@skybrush/flockwave-spec';

import { StartMethod } from './enums';
import {
  setShowAuthorization,
  setStartMethod,
  setStartTime,
  setUAVIdsToStartAutomatically,
} from './slice';

/** Both SHOW-CFG replies and X-SHOW-CFG notifications carry the full start. */
export function serverShowSettingsActions(config?: DroneShowConfiguration) {
  const start = config?.start;
  if (
    !start ||
    (start.time != null && !Number.isFinite(start.time)) ||
    (start.method !== 'auto' && start.method !== 'rc') ||
    !Array.isArray(start.uavIds)
  ) {
    return [];
  }

  const { authorized, clock, time, method, uavIds } = start;
  return [
    setShowAuthorization(authorized === true),
    setStartMethod(method === 'auto' ? StartMethod.AUTO : StartMethod.RC),
    setUAVIdsToStartAutomatically(uavIds.filter((id) => id != null)),
    setStartTime({ clock, time }),
  ];
}
