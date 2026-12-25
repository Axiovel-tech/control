import { showWarning } from '~/features/snackbar/actions';
import i18n from '~/i18n';

/**
 * Warns when the page came from an address that the browser does not trust,
 * such as plain HTTP from another computer. Browsers leave out the checksum
 * functions there that shows, music, firmware and flight logs depend on.
 */
export const warnAboutInsecureAddress = () => {
  if (!window.isSecureContext) {
    showWarning(i18n.t('general.insecureAddress'), {
      permanent: true,
      topic: 'insecure-address',
    });
  }
};
