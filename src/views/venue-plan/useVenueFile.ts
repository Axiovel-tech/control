import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { importVenueFile, removeVenue } from '~/features/venue-plan/actions';
import { VenuePlanFileError } from '~/features/venue-plan/plan-file';
import { useAppDispatch } from '~/store/hooks';

/** Loads and removes the venue, and says what is wrong with a file. */
export const useVenueFile = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);

  const load = async (file: File) => {
    setIsLoading(true);
    setError(undefined);
    try {
      await dispatch(importVenueFile(file));
    } catch (caught) {
      setError(
        caught instanceof VenuePlanFileError
          ? t(`venuePlan.fileError.${caught.reason}`, { where: caught.where })
          : t('venuePlan.fileError.unreadable')
      );
    } finally {
      setIsLoading(false);
    }
  };

  const remove = () => {
    setError(undefined);
    void dispatch(removeVenue());
  };

  return { error, isLoading, load, remove };
};
