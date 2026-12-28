import { describe, expect, jest, test } from '@jest/globals';

// The build-time configuration is a webpack alias; these steps do not read it
jest.mock('config', () => ({ __esModule: true, default: {} }), {
  virtual: true,
});

import { chooseShowPanelTargets } from '~/features/uav-control/targets';
import { GeofenceAction } from '~/features/safety/model';
import reducer from '~/features/mission/slice';
import migrate from '~/store/migrations';

const fleet = {
  allUAVIds: ['04', '07', '12'],
  selectedUAVIds: ['07'],
};

describe('show panel targets', () => {
  test('broadcast targets the drones mapped to the show', () => {
    expect(
      chooseShowPanelTargets({
        ...fleet,
        broadcast: true,
        missionUAVIds: ['04', '12'],
      })
    ).toEqual(['04', '12']);
  });

  test('broadcast with an empty mapping targets every known drone', () => {
    expect(
      chooseShowPanelTargets({ ...fleet, broadcast: true, missionUAVIds: [] })
    ).toEqual(['04', '07', '12']);
  });

  test('selection mode targets the selection, whatever the mapping', () => {
    expect(
      chooseShowPanelTargets({ ...fleet, broadcast: false, missionUAVIds: [] })
    ).toEqual(['07']);
  });
});

describe('mission defaults', () => {
  test('a geofence breach lands in place by default', () => {
    expect(reducer(undefined, { type: '@@INIT' }).geofenceAction).toBe(
      GeofenceAction.LAND
    );
  });
});

describe('store migration to version 10', () => {
  const stored = (geofenceAction: string) => ({
    _persist: { version: 9, rehydrated: false },
    mission: { geofenceAction },
  });

  test('a stored Return geofence action becomes Land', async () => {
    const state = await migrate(stored(GeofenceAction.RETURN), 10);
    expect(state).toMatchObject({
      mission: { geofenceAction: GeofenceAction.LAND },
    });
  });

  test('any other stored geofence action is kept', async () => {
    const state = await migrate(stored(GeofenceAction.REPORT), 10);
    expect(state).toMatchObject({
      mission: { geofenceAction: GeofenceAction.REPORT },
    });
  });
});
