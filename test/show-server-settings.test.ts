import { expect, test } from '@jest/globals';

import { serverShowSettingsActions } from '~/features/show/server-settings';
import reducer, { synchronizeShowSettings } from '~/features/show/slice';

test('a broadcast clears the scheduled start without starting another sync', () => {
  const start = {
    authorized: true,
    clock: null,
    method: 'auto' as const,
    time: 123,
    uavIds: ['1'],
  };
  let state = reducer(undefined, { type: 'init' });
  for (const action of serverShowSettingsActions({ start })) {
    state = reducer(state, action);
  }
  expect(state.start).toMatchObject({ authorized: true, utcTime: 123 });

  const actions = serverShowSettingsActions({
    start: {
      ...start,
      authorized: false,
      time: null,
      method: 'rc',
      uavIds: [],
    },
  });
  for (const action of actions) {
    expect(synchronizeShowSettings.match(action)).toBe(false);
    state = reducer(state, action);
  }
  expect(state.start).toMatchObject({
    authorized: false,
    utcTime: undefined,
    method: 'rc',
    uavIds: [],
  });
});
