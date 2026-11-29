import { describe, expect, test } from '@jest/globals';

import {
  E2E_SERVER_PORT_PARAM,
  resolveE2EServerPort,
} from '../config/e2e-server-port';

const at = (query: string): string => `http://localhost:8180/${query}`;

describe('resolveE2EServerPort()', () => {
  test('takes the port from the page URL', () => {
    expect(
      resolveE2EServerPort({
        href: at(`?${E2E_SERVER_PORT_PARAM}=25010`),
        baked: '',
      })
    ).toBe(25_010);
  });

  test('prefers the page URL over the port baked in at build time', () => {
    expect(
      resolveE2EServerPort({
        href: at(`?pristine=1&${E2E_SERVER_PORT_PARAM}=25010`),
        baked: '5100',
      })
    ).toBe(25_010);
  });

  test('falls back to the baked port when the URL has none', () => {
    expect(resolveE2EServerPort({ href: at(''), baked: '5100' })).toBe(5100);
  });

  test('falls back to the baked port when there is no page', () => {
    expect(resolveE2EServerPort({ href: undefined, baked: '5100' })).toBe(5100);
  });

  test.each(['abc', '0', '-1', '65536', '50.5', ''])(
    'rejects %j from the URL and from the build',
    (raw) => {
      expect(
        resolveE2EServerPort({
          href: at(`?${E2E_SERVER_PORT_PARAM}=${raw}`),
          baked: raw,
        })
      ).toBeUndefined();
    }
  );

  test('a rejected URL value does not hide a valid baked one', () => {
    expect(
      resolveE2EServerPort({
        href: at(`?${E2E_SERVER_PORT_PARAM}=abc`),
        baked: '5100',
      })
    ).toBe(5100);
  });
});
