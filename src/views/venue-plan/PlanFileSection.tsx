import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  createEmptyVenuePlan,
  parseVenuePlan,
  serializeVenuePlan,
  VenuePlanFileError,
  venuePlanFileName,
} from '~/features/venue-plan/plan-file';
import type { VenuePlan } from '~/features/venue-plan/types';
import { writeTextToFile } from '~/utils/filesystem';

type PlanFileSectionProps = {
  plan?: VenuePlan;
  onLoad: (plan: VenuePlan) => void;
};

const PlanFileSection = ({ plan, onLoad }: PlanFileSectionProps) => {
  const { t } = useTranslation();
  const [error, setError] = useState<string>();

  const messageOf = (caught: unknown): string =>
    caught instanceof VenuePlanFileError
      ? t(`venuePlan.fileError.${caught.reason}`, { where: caught.where })
      : t('venuePlan.fileError.unreadable');

  const importFile = async (file: File) => {
    try {
      onLoad(parseVenuePlan(await file.text()));
      setError(undefined);
    } catch (caught) {
      setError(messageOf(caught));
    }
  };

  /** Writes only a file that Import takes back. */
  const exportFile = (current: VenuePlan) => {
    const text = serializeVenuePlan(current);
    try {
      parseVenuePlan(text);
    } catch (caught) {
      setError(messageOf(caught));
      return;
    }

    setError(undefined);
    void writeTextToFile(text, venuePlanFileName(current));
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography
          variant='subtitle2'
          data-testid='venue-plan-name'
          sx={{ flex: 1, minWidth: 0 }}
          noWrap
        >
          {plan?.name ?? t('venuePlan.noPlan')}
        </Typography>
        <Button
          size='small'
          data-testid='venue-plan-new'
          onClick={() => {
            onLoad(createEmptyVenuePlan(t('venuePlan.newName')));
            setError(undefined);
          }}
        >
          {t('venuePlan.new')}
        </Button>
        <Button size='small' component='label' data-testid='venue-plan-import'>
          {t('venuePlan.import')}
          <input
            hidden
            type='file'
            accept='.json,application/json'
            data-testid='venue-plan-import-input'
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file !== undefined) {
                void importFile(file);
              }
            }}
          />
        </Button>
        <Button
          size='small'
          disabled={plan === undefined}
          data-testid='venue-plan-export'
          onClick={() => {
            if (plan !== undefined) {
              exportFile(plan);
            }
          }}
        >
          {t('venuePlan.export')}
        </Button>
      </Box>
      {error !== undefined && (
        <Alert severity='error' data-testid='venue-plan-import-error'>
          {error}
        </Alert>
      )}
    </Box>
  );
};

export default PlanFileSection;
