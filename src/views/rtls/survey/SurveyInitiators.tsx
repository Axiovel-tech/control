/**
 * @file The initiators of the fit: the server's recommendation with its
 * reason, B as chosen (any other anchor of the survey, or none), and the
 * server's warnings on that choice. A is always A0, the time reference;
 * the commit applies B. None of the warnings blocks the commit.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { type RtlsSurveyInitiators } from '~/features/rtls/survey-messages';

import { type AnchorNamer } from './labels';
import { GateEntries } from './SurveyGate';

/** The select's value for one initiator. */
const NONE = 'none';

/** The reason of the recommendation, by what made A the time reference. */
const REASON_KEYS: Record<string, string> = {
  power: 'rtlsSurvey.initiators.reason.power',
  heard: 'rtlsSurvey.initiators.reason.heard',
  low: 'rtlsSurvey.initiators.reason.low',
  mac: 'rtlsSurvey.initiators.reason.mac',
  'time-reference': 'rtlsSurvey.initiators.reason.timeReference',
};

type SurveyInitiatorsProps = {
  initiators: RtlsSurveyInitiators;
  /** The anchors of the survey. */
  anchors: string[];
  nameOf: AnchorNamer;
  disabled: boolean;
  onChoose: (b: string | undefined) => void;
};

const SurveyInitiators = ({
  initiators,
  anchors,
  nameOf,
  disabled,
  onChoose,
}: SurveyInitiatorsProps) => {
  const { t } = useTranslation();
  const { a, b, recommended, supported, warnings } = initiators;
  if (a === undefined) {
    return null;
  }
  const label = (id: string) =>
    id === recommended?.b
      ? t('rtlsSurvey.initiators.recommendedOption', { anchor: nameOf(id) })
      : nameOf(id);
  return (
    <Box
      data-testid='rtls-survey-initiators'
      data-overridden={initiators.overridden}
      sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant='body2'>
          {t('rtlsSurvey.initiators.a', { anchor: nameOf(a) })}
        </Typography>
        <TextField
          select
          size='small'
          label={t('rtlsSurvey.initiators.b')}
          value={b ?? NONE}
          disabled={disabled || !supported}
          sx={{ minWidth: 180 }}
          slotProps={{
            htmlInput: { 'data-testid': 'rtls-survey-initiator-b' },
          }}
          onChange={(event) =>
            onChoose(
              event.target.value === NONE ? undefined : event.target.value
            )
          }
        >
          {anchors
            .filter((id) => id !== a)
            .map((id) => (
              <MenuItem key={id} value={id}>
                {label(id)}
              </MenuItem>
            ))}
          <MenuItem value={NONE}>{t('rtlsSurvey.initiators.none')}</MenuItem>
        </TextField>
      </Box>
      {recommended !== undefined && (
        <Typography
          variant='caption'
          color='textSecondary'
          data-testid='rtls-survey-initiators-reason'
        >
          {t(REASON_KEYS[recommended.role] ?? REASON_KEYS.mac)}
        </Typography>
      )}
      {!supported && (
        <Typography variant='caption' color='textSecondary'>
          {t('rtlsSurvey.initiators.unsupported')}
        </Typography>
      )}
      {warnings.length > 0 && (
        <Alert
          severity='warning'
          data-testid='rtls-survey-initiators-warnings'
          sx={{ py: 0 }}
        >
          <GateEntries entries={warnings} nameOf={nameOf} />
        </Alert>
      )}
    </Box>
  );
};

export default SurveyInitiators;
