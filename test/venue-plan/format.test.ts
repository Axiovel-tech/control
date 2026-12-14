import { describe, expect, test } from '@jest/globals';

import { parseDecimal } from '~/views/venue-plan/format';

describe('typed numbers', () => {
  test('take a comma or a point as the decimal separator', () => {
    expect(parseDecimal('12,5')).toBe(12.5);
    expect(parseDecimal(' 12.5 ')).toBe(12.5);
    expect(parseDecimal('-3')).toBe(-3);
  });

  test('are not numbers while empty or half typed', () => {
    for (const text of ['', ' ', '-', '1,2,3', 'abc', '1.2.3']) {
      expect(parseDecimal(text)).toBeUndefined();
    }
  });
});
