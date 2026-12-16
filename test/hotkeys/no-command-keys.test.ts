import { describe, expect, jest, test } from '@jest/globals';

// The show configurator's own keys (3D editor navigation) pull in modules jest
// cannot load; they are not part of this check
jest.mock('~/features/show-configurator/hotkeys', () => ({ keyMap: {} }));
jest.mock('~/utils/full-screen', () => ({ FULL_SCREEN_HOTKEY: 'f11' }));

import keyMap from '~/features/hotkeys/keymap';

// Gerard, 2026-12-16: the crew uses no shortcuts, so a key pressed by accident
// must not be able to command drones. Add one back only on purpose.
describe('keyboard shortcuts', () => {
  test('no key sends a command to drones or changes where commands go', () => {
    const risky = Object.keys(keyMap).filter((action) =>
      /^SEND_|BROADCAST|PREFERRED_CHANNEL/.test(action)
    );
    expect(risky).toEqual([]);
  });
});
