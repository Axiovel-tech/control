import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { importVenueFile, removeVenue } from '~/features/venue-plan/actions';
import { HallStorageError } from '~/features/venue-plan/hall-storage';
import { VenuePlanFileError } from '~/features/venue-plan/plan-file';
import { useAppDispatch } from '~/store/hooks';

const describeError = (error: unknown, t: TFunction): string => {
  if (error instanceof VenuePlanFileError) {
    return t(`venuePlan.fileError.${error.reason}`, { where: error.where });
  }

  return error instanceof HallStorageError
    ? t('venuePlan.notStored')
    : t('venuePlan.fileError.unreadable');
};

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
      setError(describeError(caught, t));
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
