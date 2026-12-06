import { describe, expect, it, jest } from '@jest/globals';

// The build-time configuration is a webpack alias; the venue plan step
// does not read it.
jest.mock('config', () => ({ __esModule: true, default: {} }), {
  virtual: true,
});

import migrate from '~/store/migrations';

const layer = (id: string, type: string) => ({
  id,
  type,
  label: id,
  visible: true,
  parameters: {},
});

const stored = (layers: Array<{ id: string; type: string }>) => ({
  _persist: { version: 5, rehydrated: false },
  map: {
    layers: {
      byId: Object.fromEntries(
        layers.map(({ id, type }) => [id, layer(id, type)])
      ),
      order: layers.map(({ id }) => id),
    },
  },
});

describe('store migration to version 6', () => {
  it('puts the venue plan layer right above the venue grid', async () => {
    const state = await migrate(
      stored([
        { id: 'venueGrid', type: 'venueGrid' },
        { id: 'uavs', type: 'uavs' },
      ]),
      6
    );

    expect(state).toMatchObject({
      map: {
        layers: {
          order: ['venueGrid', 'venuePlan', 'uavs'],
          byId: { venuePlan: { type: 'venuePlan', visible: true } },
        },
      },
    });
  });

  it('keeps a venue plan layer the operator already has', async () => {
    const state = await migrate(
      stored([
        { id: 'plan', type: 'venuePlan' },
        { id: 'venueGrid', type: 'venueGrid' },
      ]),
      6
    );

    expect(state).toMatchObject({
      map: { layers: { order: ['plan', 'venueGrid'] } },
    });
  });
});
