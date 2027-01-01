import { describe, expect, it, jest } from '@jest/globals';

// The build-time configuration is a webpack alias; this step does not read it.
jest.mock('config', () => ({ __esModule: true, default: {} }), {
  virtual: true,
});

import reducer from '~/features/mission/slice';
import { GeofenceAction } from '~/features/safety/model';
import migrate from '~/store/migrations';

const migrateAction = async (geofenceAction: GeofenceAction) => {
  const stored = {
    _persist: { version: 8, rehydrated: false },
    mission: { geofenceAction },
  };
  return migrate(stored, 9);
};

describe('geofence action', () => {
  it('leaves the setting of the drones alone by default', () => {
    expect(reducer(undefined, { type: 'init' }).geofenceAction).toBe(
      GeofenceAction.KEEP_CURRENT
    );
  });

  it('moves a stored old default to the new one', async () => {
    expect(await migrateAction(GeofenceAction.RETURN)).toHaveProperty(
      'mission.geofenceAction',
      GeofenceAction.KEEP_CURRENT
    );
  });

  it('keeps any other stored choice', async () => {
    expect(await migrateAction(GeofenceAction.LAND)).toHaveProperty(
      'mission.geofenceAction',
      GeofenceAction.LAND
    );
  });
});
