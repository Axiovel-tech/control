import { beforeAll, describe, expect, test } from '@jest/globals';
import i18next from 'i18next';

import en from '~/i18n/en.json';

/**
 * React escapes what it renders, so these texts must not be escaped before:
 * console commands and server reasons hold quotes and slashes.
 */
describe('texts about drone commands show what they quote as it is', () => {
  const i18n = i18next.createInstance();

  beforeAll(async () => {
    await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  });

  const command = 'param "A/B" 1';

  test('confirmation dialog', () => {
    const targets = '07';
    expect(i18n.t('droneCommand.confirm.title', { command })).toBe(
      `${command}?`
    );
    expect(i18n.t('droneCommand.confirm.message', { command, targets })).toBe(
      `Sends “${command}” to 07.`
    );
    expect(
      i18n.t('droneCommand.confirm.messageWithWarning', {
        command,
        targets,
        warning: "Don't stand near it.",
      })
    ).toBe(`Sends “${command}” to 07. Don't stand near it.`);
  });

  test('failure reasons of the server', () => {
    expect(
      i18n.t('droneCommand.result.failedFor', {
        command: 'Hold',
        failed: 1,
        total: 2,
        details: "07 (drone can't hold/land)",
      })
    ).toBe("Hold failed for 1 of 2 drones: 07 (drone can't hold/land)");
  });
});
