import { expect, test } from '@jest/globals';

import UAV from '~/model/uav';

const status = (timestamp: number, extra: Record<string, unknown> = {}) => ({
  id: '17',
  timestamp,
  position: [413e6, 21e6, 98_500, 0],
  ...extra,
});

test('the time of the position stays while only heartbeats arrive', () => {
  const uav = new UAV('17');
  uav.handleUAVStatusInfo(status(1000) as never);
  expect(uav.toJSON().positionUpdatedAt).toBeUndefined();

  for (const timestamp of [2000, 3000]) {
    uav.handleUAVStatusInfo(
      status(timestamp, { positionTimestamp: 2000 }) as never
    );
  }
  expect(uav.toJSON()).toMatchObject({
    lastUpdated: 3000,
    positionUpdatedAt: 2000,
  });
});
