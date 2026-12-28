import { describe, expect, it, jest } from '@jest/globals';

// The build-time configuration is a webpack alias; this step does not read it.
jest.mock('config', () => ({ __esModule: true, default: {} }), {
  virtual: true,
});

import migrate from '~/store/migrations';

describe('store migration to version 7', () => {
  it('leaves the old 3D view behind but keeps what the user chose', async () => {
    const stored = {
      _persist: { version: 6, rehydrated: false },
      threeD: { navigation: { mode: 'walk' } },
      settings: {
        threeD: {
          scenery: 'outdoor',
          quality: 'medium',
          grid: '2x2',
          lighting: 'light',
          showAxes: true,
        },
      },
    };
    const state = await migrate(stored, 7);

    expect(state).not.toHaveProperty('threeD');
    expect(state).toHaveProperty('settings.threeD', {
      detail: 'auto',
      grid: '1m',
      lighting: 'light',
      showAnchors: true,
      showAxes: false,
      showLimits: false,
      showNames: false,
    });
  });
});
