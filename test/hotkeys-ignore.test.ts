import { describe, expect, test } from '@jest/globals';

import {
  OWNS_KEYS_ATTRIBUTE,
  shouldHotkeysIgnoreEvent,
} from '~/features/hotkeys/ignore';

type FakeElement = {
  tag: string;
  isContentEditable?: boolean;
  insideDialog?: boolean;
};

// The tests run without a DOM; this stands in for the element a key went to.
const keyDownOn = ({
  tag,
  isContentEditable = false,
  insideDialog = false,
}: FakeElement): KeyboardEvent =>
  ({
    target: {
      isContentEditable,
      matches: (selector: string) => selector.split(', ').includes(tag),
      closest: (selector: string) =>
        insideDialog && selector === `[${OWNS_KEYS_ATTRIBUTE}]` ? {} : null,
    },
  }) as unknown as KeyboardEvent;

describe('shouldHotkeysIgnoreEvent', () => {
  test('leaves keys on the page to the app hotkeys', () => {
    expect(shouldHotkeysIgnoreEvent(keyDownOn({ tag: 'button' }))).toBe(false);
  });

  test('ignores keys typed in a form field', () => {
    expect(shouldHotkeysIgnoreEvent(keyDownOn({ tag: 'input' }))).toBe(true);
    expect(
      shouldHotkeysIgnoreEvent(
        keyDownOn({ tag: 'div', isContentEditable: true })
      )
    ).toBe(true);
  });

  test('ignores keys inside a confirmation dialog, so Enter confirms it', () => {
    expect(
      shouldHotkeysIgnoreEvent(keyDownOn({ tag: 'button', insideDialog: true }))
    ).toBe(true);
  });
});
