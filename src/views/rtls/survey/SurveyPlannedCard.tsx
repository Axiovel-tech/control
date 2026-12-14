/**
 * @file The held fit against the loaded profile: how far the measured cell
 * is from the planned shape and, per anchor, an arrow from its planned spot
 * towards where it stands, drawn as the plan view draws it, with how far it
 * is from there in the frame of the fit. With two anchors that look
 * swapped it shows the cell once the swap is accepted: the two marked as
 * swapped and no offsets. The alarm for anchors that look swapped or stand
 * far from their spot is its own component, shown with the gate so that it
 * is never below the fold.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { type FrameTransform } from '~/features/rtls/survey-frame';
import {
  type PlannedPoint,
  type RtlsSurveyProfile,
} from '~/features/rtls/survey-profile';
import {
  changedVerticalPairs,
  PLANNED_ALARM_M,
  type RtlsSurveyComparison,
  type RtlsSurveyPlanLevel,
  type RtlsSurveyPlanOffset,
} from '~/features/rtls/survey-profile-compare';

import {
  type AnchorNamer,
  lengthText,
  metres,
  PLAN_LEVEL_PALETTE,
} from './labels';

type SurveyPlannedCardProps = {
  comparison: RtlsSurveyComparison;
  profile: RtlsSurveyProfile;
  /** How the plan view draws the frame of the fit. */
  planTransform: FrameTransform;
  nameOf: AnchorNamer;
};

/** A signed length in metres (+0.12, -1.40). */
const signedMetres = (value: number): string => {
  const text = metres(value);
  return text.startsWith('-') || Number(text) === 0 ? text : `+${text}`;
};

/** The side of the arrow glyph, px. */
const GLYPH_PX = 24;

/** An offset below this is drawn as a dot, metres. */
const DOT_BELOW_M = 0.03;

const LevelDot = ({ level }: { level: RtlsSurveyPlanLevel }) => (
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

/**
 * An arrow from the planned spot (the centre) towards where the anchor
 * stands, north up as on the plan: full length at the alarm bound.
 */
const OffsetGlyph = ({
  offset,
  level,
  transform: { cos, sin },
}: {
  offset: RtlsSurveyPlanOffset;
  level: RtlsSurveyPlanLevel;
  transform: FrameTransform;
}) => {
  const theme = useTheme();
  const color = theme.palette[PLAN_LEVEL_PALETTE[level]].main;
  const half = GLYPH_PX / 2;
  const { dx, dy, horizontalM } = offset;
  if (horizontalM < DOT_BELOW_M) {
    return (
      <svg width={GLYPH_PX} height={GLYPH_PX} data-glyph='dot'>
        <circle cx={half} cy={half} r={3} fill={color} />
      </svg>
    );
  }
  // the frame turned onto the plan: north up, east right
  const north = cos * dx - sin * dy;
  const east = sin * dx + cos * dy;
  const length =
    ((half - 2) * Math.min(horizontalM, PLANNED_ALARM_M)) / PLANNED_ALARM_M;
  const ux = east / horizontalM;
  const uy = -north / horizontalM;
  const tipX = half + ux * length;
  const tipY = half + uy * length;
  const head = 4;
  return (
    <svg width={GLYPH_PX} height={GLYPH_PX} data-glyph='arrow'>
      <circle cx={half} cy={half} r={2} fill='none' stroke={color} />
      <line
        x1={half}
        y1={half}
        x2={tipX}
        y2={tipY}
        stroke={color}
        strokeWidth={2}
      />
      <polygon
        points={`${tipX},${tipY} ${tipX - ux * head - uy * head * 0.6},${
          tipY - uy * head + ux * head * 0.6
        } ${tipX - ux * head + uy * head * 0.6},${
          tipY - uy * head - ux * head * 0.6
        }`}
        fill={color}
      />
    </svg>
  );
};

/** The alarm of a comparison: anchors that look swapped or are misplaced. */
export const SurveyPlanAlarm = ({
  comparison: { anchors, misplaced, swapped, shape },
  planned,
  measured,
  nameOf,
}: {
  comparison: RtlsSurveyComparison;
  planned?: Record<string, PlannedPoint>;
  measured?: Record<string, PlannedPoint>;
  nameOf: AnchorNamer;
}) => {
  const { t } = useTranslation();
  if (swapped === undefined && misplaced.length === 0) {
    return null;
  }
  const changed =
    planned && measured && !swapped
      ? changedVerticalPairs(planned, measured)
      : [];
  const shapeOf = (id: string) =>
    anchors.find((anchor) => anchor.id === id)?.shapeM ?? 0;
  return (
    <Alert
      data-testid='rtls-survey-profile-swap'
      severity='error'
      sx={{
        flex: '1 1 300px',
        py: 0,
        px: 1,
        '& .MuiAlert-message': { py: 0.75, width: '100%' },
      }}
    >
      {swapped === undefined ? (
        <details data-testid='rtls-survey-profile-deviations'>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
            {t('rtlsSurvey.profile.deviations', {
              count: misplaced.length,
              worst: lengthText(shape.worstM),
              anchor: nameOf(shape.worst),
            })}
          </summary>
          <Typography variant='body2' sx={{ mt: 0.5 }}>
            {t('rtlsSurvey.profile.aligned')}
          </Typography>
          <Box component='ul' sx={{ m: 0, pl: 2.5 }}>
            {misplaced.map((id) => (
              <li key={id}>
                {t('rtlsSurvey.profile.misplaced', {
                  anchor: nameOf(id),
                  distance: lengthText(shapeOf(id)),
                })}
              </li>
            ))}
          </Box>
        </details>
      ) : (
        t('rtlsSurvey.profile.swapped', {
          a: nameOf(swapped[0]),
          b: nameOf(swapped[1]),
        })
      )}
      {changed.length > 0 && (
        <Box sx={{ mt: 0.5 }} data-testid='rtls-survey-stack-differences'>
          <Typography variant='body2'>
            {t('rtlsSurvey.profile.stackMeasured', {
              pairs: changed
                .map(({ base, found }) =>
                  t('rtlsSurvey.profile.stackPair', {
                    low: nameOf(base),
                    high: nameOf(found),
                  })
                )
                .join('  ·  '),
            })}
          </Typography>
          <Typography variant='body2'>
            {t('rtlsSurvey.profile.stackPlanned', {
              pairs: changed
                .map(({ base, expected }) =>
                  t('rtlsSurvey.profile.stackPair', {
                    low: nameOf(base),
                    high: nameOf(expected),
                  })
                )
                .join('  ·  '),
            })}
          </Typography>
        </Box>
      )}
    </Alert>
  );
};

const SurveyPlannedCard = ({
  comparison: { anchors, shape, swapped },
  profile,
  planTransform,
  nameOf,
}: SurveyPlannedCardProps) => {
  const { t } = useTranslation();
  const tierOf = (slot: number) =>
    profile.anchors.find((anchor) => anchor.slot === slot)?.tier;
  const offsets = anchors.some(({ offset }) => offset !== undefined);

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
            rms: lengthText(shape.rmsM),
            worst: lengthText(shape.worstM),
            anchor: nameOf(shape.worst),
          })}
        </Typography>
      </Box>
      {offsets && (
        <Typography variant='caption' color='text.secondary'>
          {t('rtlsSurvey.profile.frameOffsets')}
        </Typography>
      )}
      {!offsets && swapped === undefined && (
        <Typography variant='caption' color='textSecondary'>
          {t('rtlsSurvey.profile.offsetsUnknown')}
        </Typography>
      )}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size='small'>
          <TableHead>
            <TableRow>
              <TableCell>{t('rtlsSurvey.result.anchor')}</TableCell>
              <TableCell>{t('rtlsSurvey.profile.tier')}</TableCell>
              {offsets && (
                <>
                  <TableCell padding='checkbox' />
                  <TableCell align='right'>
                    {t('rtlsSurvey.profile.horizontal')}
                  </TableCell>
                  <TableCell align='right'>
                    {t('rtlsSurvey.profile.height')}
                  </TableCell>
                </>
              )}
              {swapped !== undefined && <TableCell />}
              <TableCell padding='checkbox' />
            </TableRow>
          </TableHead>
          <TableBody>
            {anchors.map(({ id, slot, offset, level }) => (
              <TableRow
                key={id}
                data-testid={`rtls-survey-planned-${id}`}
                data-level={level}
              >
                <TableCell>{nameOf(id)}</TableCell>
                <TableCell>{tierOf(slot)}</TableCell>
                {swapped !== undefined && (
                  <TableCell
                    data-testid={
                      swapped.includes(id)
                        ? 'rtls-survey-planned-swapped'
                        : undefined
                    }
                    sx={{ color: 'error.main', fontWeight: 'bold' }}
                  >
                    {swapped.includes(id) && t('rtlsSurvey.profile.swappedRow')}
                  </TableCell>
                )}
                {offset !== undefined && (
                  <>
                    <TableCell padding='checkbox' sx={{ lineHeight: 0 }}>
                      <OffsetGlyph
                        offset={offset}
                        level={level}
                        transform={planTransform}
                      />
                    </TableCell>
                    <TableCell align='right'>
                      {metres(offset.horizontalM)}
                    </TableCell>
                    <TableCell align='right'>
                      {signedMetres(offset.heightM)}
                    </TableCell>
                  </>
                )}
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
