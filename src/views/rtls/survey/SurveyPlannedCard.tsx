/**
 * @file The held fit against the loaded profile: how far the measured cell
 * is from the planned shape, an alarm for anchors that look swapped or stand
 * far from their spot, and per anchor how far it is from where it was
 * planned, in the frame of the fit.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { type RtlsSurveyProfile } from '~/features/rtls/survey-profile';
import { type RtlsSurveyComparison } from '~/features/rtls/survey-profile-compare';

import {
  type AnchorNamer,
  centimetres,
  metres,
  PLAN_LEVEL_PALETTE,
} from './labels';

type SurveyPlannedCardProps = {
  comparison: RtlsSurveyComparison;
  profile: RtlsSurveyProfile;
  nameOf: AnchorNamer;
};

/** A signed length in metres (+0.12, -1.40). */
const signedMetres = (value: number): string => {
  const text = metres(value);
  return text.startsWith('-') || Number(text) === 0 ? text : `+${text}`;
};

const LevelDot = ({ level }: { level: keyof typeof PLAN_LEVEL_PALETTE }) => (
  <Box
    component='span'
    sx={{
      display: 'inline-block',
      width: 10,
      height: 10,
      borderRadius: '50%',
      bgcolor: `${PLAN_LEVEL_PALETTE[level]}.main`,
    }}
  />
);

const SurveyPlannedCard = ({
  comparison,
  profile,
  nameOf,
}: SurveyPlannedCardProps) => {
  const { t } = useTranslation();
  const { anchors, misplaced, shape, swapped } = comparison;
  const shapeOf = (id: string) =>
    anchors.find((anchor) => anchor.id === id)?.shapeM ?? 0;
  const tierOf = (slot: number) =>
    profile.anchors.find((anchor) => anchor.slot === slot)?.tier;

  return (
    <Box
      data-testid='rtls-survey-planned'
      data-level={shape.level}
      sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}
    >
      <Box
        data-testid='rtls-survey-planned-shape'
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 1,
          py: 0.5,
          borderLeft: 4,
          borderColor: `${PLAN_LEVEL_PALETTE[shape.level]}.main`,
        }}
      >
        <LevelDot level={shape.level} />
        <Typography variant='body2'>
          {t('rtlsSurvey.profile.shape', {
            rms: centimetres(shape.rmsM),
            worst: centimetres(shape.worstM),
            anchor: nameOf(shape.worst),
          })}
        </Typography>
      </Box>
      {(swapped !== undefined || misplaced.length > 0) && (
        <Alert
          data-testid='rtls-survey-profile-swap'
          severity='error'
          variant='filled'
        >
          {swapped === undefined
            ? misplaced.map((id) => (
                <div key={id}>
                  {t('rtlsSurvey.profile.misplaced', {
                    anchor: nameOf(id),
                    distance: metres(shapeOf(id)),
                  })}
                </div>
              ))
            : t('rtlsSurvey.profile.swapped', {
                a: nameOf(swapped[0]),
                b: nameOf(swapped[1]),
              })}
        </Alert>
      )}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size='small'>
          <TableHead>
            <TableRow>
              <TableCell>{t('rtlsSurvey.result.anchor')}</TableCell>
              <TableCell>{t('rtlsSurvey.profile.tier')}</TableCell>
              <TableCell align='right'>
                {t('rtlsSurvey.profile.horizontal')}
              </TableCell>
              <TableCell align='right'>
                {t('rtlsSurvey.profile.height')}
              </TableCell>
              <TableCell padding='checkbox' />
            </TableRow>
          </TableHead>
          <TableBody>
            {anchors.map(({ id, slot, horizontalM, heightM, level }) => (
              <TableRow
                key={id}
                data-testid={`rtls-survey-planned-${id}`}
                data-level={level}
              >
                <TableCell>{nameOf(id)}</TableCell>
                <TableCell>{tierOf(slot)}</TableCell>
                <TableCell align='right'>{metres(horizontalM)}</TableCell>
                <TableCell align='right'>{signedMetres(heightM)}</TableCell>
                <TableCell padding='checkbox'>
                  <LevelDot level={level} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Box>
  );
};

export default SurveyPlannedCard;
