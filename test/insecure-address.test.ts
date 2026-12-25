import { beforeEach, expect, jest, test } from '@jest/globals';

import { showWarning } from '~/features/snackbar/actions';
import { warnAboutInsecureAddress } from '~/utils/insecure-address';

jest.mock('~/features/snackbar/actions', () => ({ showWarning: jest.fn() }));
jest.mock('~/i18n', () => ({ t: (key: string) => key }));

const openFrom = (isSecureContext: boolean) => {
  Object.defineProperty(globalThis, 'window', {
    value: { isSecureContext },
    configurable: true,
  });
  warnAboutInsecureAddress();
};

beforeEach(() => {
  jest.mocked(showWarning).mockClear();
});

test('warns until closed on an address that the browser does not trust', () => {
  openFrom(false);
  expect(showWarning).toHaveBeenCalledWith(
    'general.insecureAddress',
    expect.objectContaining({ permanent: true })
  );
});

test('stays quiet on a trusted address', () => {
  openFrom(true);
  expect(showWarning).not.toHaveBeenCalled();
});
