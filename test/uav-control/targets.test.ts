import { describe, expect, test } from '@jest/globals';

import { chooseShowPanelTargets } from '~/features/uav-control/targets';
import { GeofenceAction } from '~/features/safety/model';
import reducer from '~/features/mission/slice';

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
