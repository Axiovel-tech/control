import { describe, expect, test } from '@jest/globals';

import reducer, { _showPromptDialog } from '~/features/prompt/slice';
import { PromptDialogType } from '~/features/prompt/types';

describe('prompt dialog', () => {
  test('a new dialog does not inherit the previous one’s options', () => {
    let state = reducer(
      undefined,
      _showPromptDialog({
        type: PromptDialogType.CONFIRMATION,
        message: 'Drones lose positioning while anchors sleep.',
        title: 'Sleep anchors?',
        submitButtonLabel: 'Sleep',
      })
    );
    expect(state.title).toBe('Sleep anchors?');

    state = reducer(
      state,
      _showPromptDialog({
        type: PromptDialogType.CONFIRMATION,
        message: 'Unlock the anchors?',
      })
    );
    expect(state).toMatchObject({
      open: true,
      message: 'Unlock the anchors?',
      title: undefined,
      submitButtonLabel: undefined,
    });
  });

  test('a confirmation that focuses Cancel does not make the next one do so', () => {
    let state = reducer(
      undefined,
      _showPromptDialog({
        type: PromptDialogType.CONFIRMATION,
        message: 'Return to home?',
        autoFocusButton: 'cancel',
      })
    );
    expect(state.autoFocusButton).toBe('cancel');

    state = reducer(
      state,
      _showPromptDialog({
        type: PromptDialogType.CONFIRMATION,
        message: 'Unlock the anchors?',
      })
    );
    expect(state.autoFocusButton).toBeUndefined();
  });
});
