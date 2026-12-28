/** Marks an element whose key presses belong to it, not to the app hotkeys */
export const OWNS_KEYS_ATTRIBUTE = 'data-owns-keys';

/**
 * Whether the app hotkeys ignore a key event: typing in a form field, as
 * react-hotkeys does by default, or inside a confirmation dialog, where Enter
 * presses the focused button (Cancel) instead of opening the selected drone's
 * details on top of the dialog.
 */
export const shouldHotkeysIgnoreEvent = (event: KeyboardEvent): boolean => {
  const target = event.target as HTMLElement | null;
  if (typeof target?.closest !== 'function') {
    return false;
  }

  return (
    target.isContentEditable ||
    target.matches('input, select, textarea') ||
    target.closest(`[${OWNS_KEYS_ATTRIBUTE}]`) !== null
  );
};
