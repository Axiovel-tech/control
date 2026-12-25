import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import { residualOf } from '~/features/venue-plan/registration';
import {
  fitMatches,
  getAlignment,
  getSurveyedAnchors,
  getSurveyKey,
  worstAnchorGap,
} from '~/features/venue-plan/selectors';
import { applyAlignment, type VenueMatch } from '~/features/venue-plan/slice';
import type { PlanPoint, VenuePlan } from '~/features/venue-plan/types';
import { isGPSPositionValid } from '~/model/geography';
import { UAVAge } from '~/model/uav';
import type { RootState } from '~/store/reducers';
import { createDeepResultSelector } from '~/utils/selectors';

import { parseDecimal, toCm, toM } from './format';
import PlanDrawing, { type MapMark } from './PlanDrawing';

const getMarks = createDeepResultSelector(
  getSurveyedAnchors,
  getCellFrameOnMap,
  (state: RootState) => state.uavs.byId,
  (anchors, frame, uavs): MapMark[] => {
    const spots = new Map<string, MapMark>();
    for (const { index, id, north, east } of anchors) {
      const label = index === undefined ? id : `A${index}`;
      const key = [north, east].join(',');
      const old = spots.get(key);
      spots.set(key, {
        north,
        east,
        label: old ? `${old.label} · ${label}` : label,
      });
    }
    const marks = [...spots.values()];
    if (frame) {
      for (const [id, { age, position }] of Object.entries(uavs)) {
        if (age === UAVAge.ACTIVE && isGPSPositionValid(position)) {
          const [north, east] = frame.fromLonLat([position.lon, position.lat]);
          marks.push({ north, east, label: id, drone: true });
        }
      }
    }
    return marks;
  }
);

type Side = 'plan' | 'map';
type Pending = { side: Side; point: PlanPoint };
const Coordinates = ({
  map,
  onPick,
}: {
  map: boolean;
  onPick: (point: PlanPoint) => void;
}) => {
  const { t } = useTranslation();
  const [values, setValues] = useState(['', '']);
  const [a, b] = values.map(parseDecimal);
  const labels = map
    ? [t('venuePlan.north'), t('venuePlan.east')]
    : [t('venuePlan.x'), t('venuePlan.y')];
  return (
    <Stack direction='row' spacing={1} alignItems='center' sx={{ mt: 1 }}>
      {labels.map((label, i) => (
        <TextField
          key={label}
          size='small'
          label={label}
          value={values[i]}
          slotProps={{ htmlInput: { inputMode: 'decimal' } }}
          onChange={(event) =>
            setValues(values.map((v, j) => (j === i ? event.target.value : v)))
          }
        />
      ))}
      <Button
        disabled={a === undefined || b === undefined}
        onClick={() => {
          if (a !== undefined && b !== undefined) {
            onPick([a, b]);
            setValues(['', '']);
          }
        }}
      >
        {t('venuePlan.use')}
      </Button>
    </Stack>
  );
};

/** An anchor farther than this from its place was moved, metres. */
const MOVED = 0.2;

/** Says where the matches with the anchors come from, and whether they fit. */
const AnchorNotice = ({ name, gap }: { name: string; gap: number }) => {
  const { t } = useTranslation();
  return gap > MOVED ? (
    <Alert severity='warning' data-testid='venue-anchors-moved'>
      {t('venuePlan.anchorsMoved', { name, gap: toCm(gap) })}
    </Alert>
  ) : (
    <Alert severity='info'>{t('venuePlan.anchorsMatched', { name })}</Alert>
  );
};

/** Matches to start from, and what they were made of. */
export type AnchorStart = { name: string; matches: VenueMatch[] };

type Props = { plan: VenuePlan; start?: AnchorStart; onClose: () => void };
const AlignmentDialog = ({ plan, start, onClose }: Props) => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const saved = useSelector(getAlignment);
  const survey = useSelector(getSurveyKey);
  const marks = useSelector(getMarks);
  const [openedOn] = useState(survey);
  const [matches, setMatches] = useState<VenueMatch[]>(
    start?.matches ?? (saved?.survey === survey ? saved.matches : [])
  );
  const [pending, setPending] = useState<Pending>();
  const [checking, setChecking] = useState(false);
  const [overlay, setOverlay] = useState(true);
  const [precise, setPrecise] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const count = matches.filter((m) => !m.check).length;
  const fit = fitMatches(plan, matches);
  const changed = openedOn !== survey;
  const resetPending = () => {
    setPending(undefined);
    setChecking(false);
    setError('');
    setConfirmed(false);
  };
  const pick = (side: Side, point: PlanPoint) => {
    setError('');
    if (
      matches.some((m) => {
        const [a, b] = side === 'plan' ? m.plan : [m.cell.north, m.cell.east];
        return Math.hypot(point[0] - a, point[1] - b) < 0.001;
      })
    ) {
      setError(t('venuePlan.duplicate'));
      return;
    }
    if (!pending || pending.side === side) {
      setPending({ side, point });
      return;
    }
    const [north, east] = side === 'map' ? point : pending.point;
    setMatches([
      ...matches,
      {
        plan: side === 'plan' ? point : pending.point,
        cell: { north, east },
        check: checking,
      },
    ]);
    resetPending();
  };
  const remove = (index: number) => {
    const next = matches.filter((_, i) => i !== index);
    setMatches(next.some((m) => !m.check) ? next : []);
    resetPending();
  };
  const hint = pending
    ? pending.side === 'map'
      ? t('venuePlan.pickPlan')
      : t('venuePlan.pickMap')
    : checking
      ? t('venuePlan.checkHint')
      : count === 0
        ? t('venuePlan.first')
        : count === 1
          ? t('venuePlan.second')
          : t('venuePlan.more');
  return (
    <Dialog
      open
      fullWidth
      maxWidth='lg'
      slotProps={{
        paper: { sx: { height: 'min(900px, calc(100dvh - 64px))' } },
      }}
      onClose={onClose}
      aria-labelledby='venue-align-title'
    >
      <DialogTitle id='venue-align-title' sx={{ pb: 1 }}>
        {t('venuePlan.align')}
        <Typography
          component='span'
          variant='body2'
          color='text.secondary'
          sx={{ ml: 2 }}
        >
          {plan.name}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          <Stack
            direction='row'
            justifyContent='space-between'
            alignItems='center'
          >
            <Typography variant='body2' role='status'>
              {hint}
            </Typography>
            <Button
              size='small'
              onClick={() => setPrecise(!precise)}
              aria-pressed={precise}
            >
              {precise ? t('venuePlan.hide') : t('venuePlan.precise')}
            </Button>
          </Stack>
          {changed && (
            <Alert severity='warning'>{t('venuePlan.changed')}</Alert>
          )}
          {start && fit && matches === start.matches && (
            <AnchorNotice
              name={start.name}
              gap={worstAnchorGap(fit.registration, matches)}
            />
          )}
          {error && <Alert severity='warning'>{error}</Alert>}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              gap: 1.5,
            }}
          >
            {(['plan', 'map'] as const).map((side) => {
              const map = side === 'map';
              const active = pending && pending.side !== side;
              return (
                <Box key={side} sx={{ minWidth: 0 }}>
                  <Stack
                    direction='row'
                    alignItems='center'
                    justifyContent='space-between'
                    sx={{ height: 36 }}
                  >
                    <Typography
                      variant='subtitle2'
                      color={active ? 'primary' : 'text.primary'}
                    >
                      {map ? t('venuePlan.map') : t('venuePlan.plan')}
                    </Typography>
                    {map && (
                      <FormControlLabel
                        sx={{ mr: 0 }}
                        label={
                          <Typography variant='caption'>
                            {t('venuePlan.overlay')}
                          </Typography>
                        }
                        control={
                          <Checkbox
                            size='small'
                            checked={overlay}
                            onChange={(e) => setOverlay(e.target.checked)}
                          />
                        }
                      />
                    )}
                  </Stack>
                  <Box
                    sx={{
                      borderRadius: 1,
                      outline: active ? '2px solid' : 'none',
                      outlineColor: 'primary.main',
                    }}
                  >
                    <PlanDrawing
                      plan={plan}
                      map={map}
                      marks={map ? marks : undefined}
                      overlay={overlay ? fit?.registration : undefined}
                      matches={matches}
                      pending={
                        pending?.side === side ? pending.point : undefined
                      }
                      onPick={(point) => pick(side, point)}
                    />
                  </Box>
                  {precise && (
                    <Coordinates
                      map={map}
                      onPick={(point) => pick(side, point)}
                    />
                  )}
                </Box>
              );
            })}
          </Box>
          <Stack direction='row' alignItems='center' flexWrap='wrap' gap={1}>
            <Button
              size='small'
              disabled={!pending && !matches.length}
              onClick={() =>
                pending ? resetPending() : remove(matches.length - 1)
              }
            >
              {t('venuePlan.undo')}
            </Button>
            <Button
              size='small'
              disabled={!pending && !matches.length}
              onClick={() => {
                setMatches([]);
                resetPending();
              }}
            >
              {t('venuePlan.reset')}
            </Button>
            <Box sx={{ flex: 1 }} />
            <Button
              variant={checking ? 'contained' : 'outlined'}
              size='small'
              disabled={!fit || count < 2 || Boolean(pending)}
              onClick={() => {
                setChecking(!checking);
                setError('');
              }}
            >
              {checking ? t('venuePlan.cancelCheck') : t('venuePlan.check')}
            </Button>
          </Stack>
          {count > 1 && !fit && (
            <Alert severity='warning'>{t('venuePlan.degenerate')}</Alert>
          )}
          {count === 1 && (
            <FormControlLabel
              control={
                <Checkbox
                  size='small'
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
              }
              label={
                <Typography variant='body2'>{t('venuePlan.assume')}</Typography>
              }
            />
          )}
          <Stack direction='row' gap={0.75} flexWrap='wrap' alignItems='center'>
            {matches.map((m, i) => (
              <Chip
                key={i}
                size='small'
                variant='outlined'
                color={m.check ? 'warning' : 'default'}
                label={t(
                  m.check ? 'venuePlan.checkGap' : 'venuePlan.matchGap',
                  {
                    number: i + 1,
                    gap: fit ? toCm(residualOf(fit.registration, m)) : '—',
                  }
                )}
                title={t('venuePlan.details', {
                  x: toM(m.plan[0]),
                  y: toM(m.plan[1]),
                  north: toM(m.cell.north),
                  east: toM(m.cell.east),
                })}
                onDelete={() => remove(i)}
              />
            ))}
            {count === 0 && (
              <Typography variant='caption' color='text.secondary'>
                {marks.length ? t('venuePlan.marks') : t('venuePlan.noMarks')}
              </Typography>
            )}
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{ px: 3, py: 1.5, borderTop: 1, borderColor: 'divider' }}
      >
        <Typography variant='caption' color='text.secondary' sx={{ flex: 1 }}>
          {t('venuePlan.independent')}
        </Typography>
        <Button color='inherit' onClick={onClose}>
          {t('venuePlan.cancel')}
        </Button>
        <Button
          variant='contained'
          data-testid='venue-apply'
          disabled={
            !fit ||
            changed ||
            Boolean(pending) ||
            checking ||
            (count === 1 && !confirmed)
          }
          onClick={() => {
            dispatch(applyAlignment({ survey, matches }));
            onClose();
          }}
        >
          {t('venuePlan.apply')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
export default AlignmentDialog;
