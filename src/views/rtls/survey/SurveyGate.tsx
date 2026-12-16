/**
 * @file The fit in one line and its commit gate, shown with the run and the
 * commit, never under the tables: the server's blocks, which nothing
 * dismisses, its warnings with the one acknowledgement a commit needs, or
 * the word that there is neither.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { gateVerdict } from '~/features/rtls/survey';
import {
  type RtlsSurvey,
  type RtlsSurveyGateEntry,
} from '~/features/rtls/survey-messages';

import { type AnchorNamer, centimetres } from './labels';

type SurveyGateProps = {
  survey: RtlsSurvey;
  nameOf: AnchorNamer;
  acknowledged: boolean;
  disabled?: boolean;
  onAcknowledge: (acknowledged: boolean) => void;
};

// In ab, a initiated and b measured. The warning names the measuring anchor first.
const shareFor = (pairs: RtlsSurvey['pairs'], device: string, peer: string) => {
  for (const pair of pairs) {
    if (pair.a === peer && pair.b === device) return pair.ab?.share;
    if (pair.b === peer && pair.a === device) return pair.ba?.share;
  }
  return undefined;
};

const GateEntries = ({
  entries,
  pairs,
  nameOf,
}: {
  entries: RtlsSurveyGateEntry[];
  pairs: RtlsSurvey['pairs'];
  nameOf: AnchorNamer;
}) => {
  const { t } = useTranslation();
  const describe = ({ code, detail, device, peer }: RtlsSurveyGateEntry) => {
    if (device === undefined) return detail;
    if (peer === undefined) {
      return t('rtlsSurvey.gate.entry', { anchor: nameOf(device), detail });
    }
    if (code === 'low-share') {
      const share = shareFor(pairs, device, peer);
      if (share !== undefined) {
        return t('rtlsSurvey.gate.lowShare', {
          receiver: nameOf(device),
          source: nameOf(peer),
          percent: Math.round(share * 100),
        });
      }
    }
    return t('rtlsSurvey.gate.pairEntry', {
      a: nameOf(device),
      b: nameOf(peer),
      detail,
    });
  };
  return (
    <ul style={{ margin: 0, paddingLeft: 20 }}>
      {entries.map((entry, index) => (
        <li key={index} data-code={entry.code}>
          <Typography variant='body2'>{describe(entry)}</Typography>
        </li>
      ))}
    </ul>
  );
};

const SurveyGate = ({
  survey,
  nameOf,
  acknowledged,
  disabled,
  onAcknowledge,
}: SurveyGateProps) => {
  const { t } = useTranslation();
  const { fit, gate } = survey;
  if (fit === undefined) {
    return null;
  }
  const verdict = gateVerdict(gate);
  return (
    <Box
      data-testid='rtls-survey-gate'
      data-verdict={verdict}
      sx={{
        flex: '1 1 360px',
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1,
        '& .MuiAlert-root': { py: 0, px: 1, flex: '1 1 auto', minWidth: 0 },
        '& .MuiAlert-message': {
          py: 0.5,
          minWidth: 0,
          overflowWrap: 'anywhere',
        },
      }}
    >
      <Typography
        variant='body2'
        sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
        data-testid='rtls-survey-summary'
      >
        {t('rtlsSurvey.result.summary', {
          rms: centimetres(fit.rmsM),
          worst: centimetres(fit.worstM),
        })}
        {fit.planar && ` ${t('rtlsSurvey.result.planar')}`}
      </Typography>
      {fit.notes.length > 0 && (
        <Alert severity='info' data-testid='rtls-survey-notes'>
          {fit.notes.map((note) => (
            <div key={note}>{note}</div>
          ))}
        </Alert>
      )}
      {/* a fit already on the anchors has nothing left to pass */}
      {verdict === 'clear' && survey.state !== 'committed' && (
        <Alert
          severity='success'
          data-testid='rtls-survey-gate-clear'
          sx={{ py: 0 }}
        >
          {t('rtlsSurvey.gate.clear')}
        </Alert>
      )}
      {gate.blocked.length > 0 && (
        <Alert severity='error' data-testid='rtls-survey-blocked'>
          <Typography variant='subtitle2'>
            {t('rtlsSurvey.gate.blocked')}
          </Typography>
          <GateEntries
            pairs={survey.pairs}
            entries={gate.blocked}
            nameOf={nameOf}
          />
        </Alert>
      )}
      {gate.warnings.length > 0 && (
        <Alert severity='warning' data-testid='rtls-survey-warnings'>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: 2,
            }}
          >
            <Box sx={{ flex: '1 1 auto' }}>
              <Typography variant='subtitle2'>
                {t('rtlsSurvey.gate.warnings', { count: gate.warnings.length })}
              </Typography>
              <GateEntries
                pairs={survey.pairs}
                entries={gate.warnings}
                nameOf={nameOf}
              />
            </Box>
            <FormControlLabel
              sx={{
                mr: 0,
                ml: -0.5,
                '& .MuiFormControlLabel-label': { typography: 'body2' },
              }}
              control={
                <Checkbox
                  data-testid='rtls-survey-acknowledge'
                  size='small'
                  checked={acknowledged}
                  disabled={disabled}
                  onChange={(event) => onAcknowledge(event.target.checked)}
                />
              }
              label={t('rtlsSurvey.gate.acknowledge')}
            />
          </Box>
        </Alert>
      )}
    </Box>
  );
};

export default SurveyGate;
