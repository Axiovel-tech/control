import { describe, expect, jest, test } from '@jest/globals';

import type { GPSPosition } from '~/model/geography';
import type { Latitude, Longitude } from '~/utils/geography';

const NULL_ISLAND: GPSPosition = { lon: 0 as Longitude, lat: 0 as Latitude };

const mockDrones: {
  selected: string[];
  positions: Record<string, GPSPosition[]>;
  stale: string[];
  tick: number;
} = { selected: [], positions: {}, stale: [], tick: 0 };

// The selection and the UAV registry, as the map sees them; each sample
// moves every drone to its next recorded position.
jest.mock('~/features/uavs/selectors', () => ({
  __esModule: true,
  getSelectedUAVIds: () => mockDrones.selected,
  getUAVById: (_state: object, id: string) => {
    const track = mockDrones.positions[id];
    return track === undefined
      ? undefined
      : {
          age: mockDrones.stale.includes(id) ? 'inactive' : 'active',
          position: track[Math.min(mockDrones.tick, track.length - 1)],
        };
  },
}));

import {
  centreOfDrones,
  locateSelectedDrones,
  nearestPillar,
} from '~/features/venue-plan/locate';
import { createEmptyVenuePlan } from '~/features/venue-plan/plan-file';
import { planToCell } from '~/features/venue-plan/registration';
import { setVenuePlanLocated } from '~/features/venue-plan/slice';
import type { CellPoint, VenuePlan } from '~/features/venue-plan/types';

import {
  BOX_A_REGISTRATION,
  cellOnMap,
  createVenueTestStore,
  dispatchThunk,
} from './venue-test-store';

const onMap = ({ north, east }: CellPoint): GPSPosition => {
  const [lon, lat] = cellOnMap.toLonLat([north, east]);
  return { lon, lat };
};

const nextTick = () => {
  mockDrones.tick += 1;
  return Promise.resolve();
};

describe('locating a spot from drones', () => {
  test('weighs every drone once, however many samples it has', () => {
    const { centre, spread } = centreOfDrones([
      [
        { north: 0, east: 0 },
        { north: 0, east: 0 },
        { north: 0, east: 0 },
      ],
      [{ north: 2, east: 0 }],
    ]);

    expect(centre).toEqual({ north: 1, east: 0 });
    expect(spread).toBe(1);
  });

  test('finds the drawn pillar closest to the spot', () => {
    const plan: VenuePlan = {
      ...createEmptyVenuePlan('Hall'),
      pillars: [
        { id: 'P1', center: [11.1, 6.94], size: [1, 1] },
        { id: 'P2', center: [21.5, 6.98], size: [1, 1] },
      ],
    };
    const drawn = planToCell(BOX_A_REGISTRATION, [21.5, 6.98]);
    const nearest = nearestPillar(plan, BOX_A_REGISTRATION, {
      north: drawn.north + 0.3,
      east: drawn.east - 0.4,
    });

    expect(nearest?.pillar.id).toBe('P2');
    expect(nearest?.offset).toBeCloseTo(0.5, 9);
    expect(
      nearestPillar({ ...plan, pillars: [] }, BOX_A_REGISTRATION, {
        north: 0,
        east: 0,
      })
    ).toBeUndefined();
  });

  test('averages each drone over the samples, then takes their centre', async () => {
    mockDrones.tick = 0;
    mockDrones.selected = ['1', '2', '3', '4'];
    mockDrones.positions = {
      '1': [onMap({ north: 9, east: 2 }), onMap({ north: 9.02, east: 2 })],
      '2': [onMap({ north: 7, east: 2 })],
      '3': [onMap({ north: 8, east: 3 })],
      '4': [onMap({ north: 8, east: 1 })],
    };
    const store = createVenueTestStore();
    const outcome = await dispatchThunk(store, locateSelectedDrones(nextTick));

    expect(outcome.refusal).toBeUndefined();
    const located = store.getState().venuePlan.located!;
    expect(located.droneIds).toEqual(['1', '2', '3', '4']);
    // drone 1 sits at 9.0187 on average over 15 samples
    expect(located.centre.north).toBeCloseTo(
      (9 + 0.02 * (14 / 15) + 23) / 4,
      3
    );
    expect(located.centre.east).toBeCloseTo(2, 3);
    expect(located.spread).toBeCloseTo(1.0187 - (located.centre.north - 8), 2);
  });

  test('refuses a selection it cannot use, and says why', async () => {
    const store = createVenueTestStore();
    mockDrones.tick = 0;

    mockDrones.selected = ['1'];
    expect(await dispatchThunk(store, locateSelectedDrones(nextTick))).toEqual({
      refusal: 'count',
    });

    mockDrones.selected = ['1', '2', '3', '4', '5'];
    expect(await dispatchThunk(store, locateSelectedDrones(nextTick))).toEqual({
      refusal: 'count',
    });

    mockDrones.selected = ['1', '9'];
    expect(await dispatchThunk(store, locateSelectedDrones(nextTick))).toEqual({
      refusal: 'noPosition',
      droneIds: ['9'],
    });

    expect(
      await dispatchThunk(
        createVenueTestStore({ beacons: false }),
        locateSelectedDrones(nextTick)
      )
    ).toEqual({ refusal: 'noFrame' });
    expect(store.getState().venuePlan.located).toBeUndefined();
  });

  test('refuses a drone that stopped reporting or has no fix', async () => {
    const store = createVenueTestStore();
    mockDrones.tick = 0;
    mockDrones.selected = ['1', '2', '3'];
    mockDrones.positions = {
      '1': [onMap({ north: 9, east: 2 })],
      '2': [onMap({ north: 7, east: 2 })],
      '3': [NULL_ISLAND],
    };
    mockDrones.stale = ['2'];

    expect(await dispatchThunk(store, locateSelectedDrones(nextTick))).toEqual({
      refusal: 'noPosition',
      droneIds: ['2', '3'],
    });
    mockDrones.stale = [];
  });

  test('drops the previous spot as soon as a new locate starts', async () => {
    const store = createVenueTestStore();
    store.dispatch(
      setVenuePlanLocated({
        centre: { north: 1, east: 1 },
        spread: 0.5,
        droneIds: ['1', '2'],
      })
    );
    mockDrones.selected = ['1'];

    expect(await dispatchThunk(store, locateSelectedDrones(nextTick))).toEqual({
      refusal: 'count',
    });
    expect(store.getState().venuePlan.located).toBeUndefined();
  });
});
