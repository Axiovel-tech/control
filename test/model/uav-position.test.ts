import { afterEach, expect, jest, test } from '@jest/globals';

import UAV from '~/model/uav';

afterEach(() => {
  jest.useRealTimers();
});

test('a repeated position does not count as a new one', () => {
  jest.useFakeTimers({ now: 1000 });
  const uav = new UAV('01');
  uav.position = { lat: 41, lon: 2, ahl: 3 } as UAV['position'];
  expect(uav.positionChangedAt).toBe(1000);
  jest.setSystemTime(5000);
  uav.position = { lat: 41, lon: 2, ahl: 3 } as UAV['position'];
  expect(uav.positionChangedAt).toBe(1000);
  uav.position = { lat: 41, lon: 2, ahl: 3.001 } as UAV['position'];
  expect(uav.positionChangedAt).toBe(5000);
});
