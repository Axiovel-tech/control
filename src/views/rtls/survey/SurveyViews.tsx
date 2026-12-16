/**
 * @file The two views of the survey page: the top view, in which the
 * operator places the anchors, and under it the side view of their heights.
 * Both show an anchor where the fit found it once there is one.
 */

import AddIcon from '@mui/icons-material/Add';
import FitScreenIcon from '@mui/icons-material/FitScreen';
import RemoveIcon from '@mui/icons-material/Remove';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type NePoint } from '~/features/rtls/pos-view-utils';
import {
  fromFrame,
  heldFitTransform,
  type RtlsSurveyRememberedFit,
} from '~/features/rtls/survey-frame';
import { type RtlsSurvey } from '~/features/rtls/survey-messages';
import { type RtlsSurveyProfilePage } from '~/features/rtls/survey-profile-page';
import {
  planMarkers,
  type RtlsSurveyAnchor,
  type RtlsSurveySketch,
} from '~/features/rtls/survey-sketch';

import { type AnchorNamer } from './labels';
import SurveyElevation from './SurveyElevation';
import SurveyPlan, { type SurveyPlanLayer } from './SurveyPlan';

type SurveyViewsProps = {
  /** The online anchors of the cell. */
  anchors: RtlsSurveyAnchor[];
  sketch: RtlsSurveySketch;
  survey?: RtlsSurvey;
  /** The anchors the held survey measured, online or not. */
  measured: RtlsSurveyAnchor[];
  /** The request this client last had accepted, for where its fit is drawn. */
  fittedRequest?: RtlsSurveyRememberedFit;
  nameOf: AnchorNamer;
  /** The profile loaded into the cell. */
  profile?: RtlsSurveyProfilePage;
  /** The panel stacks the map above the tables. */
  narrow: boolean;
  onMove: (id: string, point: NePoint) => void;
};

const SurveyViews = ({
  anchors,
  sketch,
  survey,
  measured,
  fittedRequest,
  nameOf,
  profile,
  narrow,
  onMove,
}: SurveyViewsProps) => {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<SurveyPlanLayer>('overlay');
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const centre = useRef({ x: 0.5, y: 0.5 });
  const zoomTo = (level: number) => {
    const view = viewport.current;
    if (view) {
      centre.current = {
        x: (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth,
        y: (view.scrollTop + view.clientHeight / 2) / view.scrollHeight,
      };
    }
    setZoom(level);
  };

  // Keep the point in the middle under the operator's eye. The SVG itself
  // grows so pointer positions still use its actual on-screen rectangle.
  useEffect(() => {
    const view = viewport.current;
    if (view) {
      view.scrollLeft =
        centre.current.x * view.scrollWidth - view.clientWidth / 2;
      view.scrollTop =
        centre.current.y * view.scrollHeight - view.clientHeight / 2;
    }
  }, [zoom]);
  const fitTransformOf = (drawn: RtlsSurveySketch) =>
    heldFitTransform({
      sketch: drawn,
      group: measured,
      echo: survey?.basis,
      remembered: fittedRequest,
      committed: survey?.state === 'committed',
    });

  // the side view: each anchor where the top view has it, with its height
  // when one is known: the fit's, else the stored one of an anchor that is
  // shown where it stores itself
  const fit = survey?.fit;
  const transform = fitTransformOf(sketch);
  const found = Object.fromEntries(
    Object.entries(fit?.anchors ?? {}).map(([id, anchor]) => [
      id,
      fromFrame(transform, anchor),
    ])
  );
  const markers = planMarkers(sketch, anchors, found);
  const elevation = anchors
    .filter(({ id }) => !sketch.excluded.includes(id))
    .map(({ id, storedDown }) => {
      const fitted = fit?.anchors[id];
      const storedHeight =
        id in sketch.positions || storedDown === undefined
          ? undefined
          : -storedDown;
      return {
        id,
        point: found[id] ?? markers[id].point,
        heightM: fitted === undefined ? storedHeight : -fitted.z,
      };
    });

  const layers: SurveyPlanLayer[] = ['overlay'];
  if (fit !== undefined) {
    layers.push('measured');
  }
  if (
    profile !== undefined &&
    Object.keys(profile.planned).length > 0 &&
    !profile.comparison?.swapped
  ) {
    layers.push('planned');
  }
  const layer = layers.includes(selected) ? selected : 'overlay';
  const hint =
    layer === 'overlay' && (!fit || survey?.state === 'committed')
      ? 'caption'
      : `${layer}Hint`;
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
        p: 1,
        minWidth: 0,
        flex: narrow ? 'none' : '1 1 auto',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 0.5,
        }}
      >
        {layers.length > 1 ? (
          <ToggleButtonGroup
            exclusive
            size='small'
            color='primary'
            value={layer}
            aria-label={t('rtlsSurvey.plan.map')}
            onChange={(_, value: SurveyPlanLayer | null) => {
              if (value !== null) {
                setSelected(value);
                setZoom(1);
              }
            }}
            sx={{
              '& .MuiToggleButton-root': {
                py: 0.5,
                px: 1,
                textTransform: 'none',
              },
            }}
          >
            {layers.map((id) => (
              <ToggleButton
                key={id}
                value={id}
                data-testid={`rtls-survey-layer-${id}`}
              >
                {t(`rtlsSurvey.plan.${id}`)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        ) : (
          <Typography variant='subtitle2'>
            {t('rtlsSurvey.plan.map')}
          </Typography>
        )}
        <Box sx={{ display: 'flex', alignItems: 'center', ml: 'auto' }}>
          <IconButton
            size='small'
            aria-label={t('rtlsSurvey.plan.zoomOut')}
            disabled={zoom <= 1}
            onClick={() => zoomTo(zoom - 0.5)}
          >
            <RemoveIcon fontSize='small' />
          </IconButton>
          <Typography
            variant='caption'
            sx={{
              minWidth: '4ch',
              textAlign: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {zoom * 100}%
          </Typography>
          <IconButton
            size='small'
            aria-label={t('rtlsSurvey.plan.zoomIn')}
            disabled={zoom >= 4}
            onClick={() => zoomTo(zoom + 0.5)}
          >
            <AddIcon fontSize='small' />
          </IconButton>
          <IconButton
            size='small'
            aria-label={t('rtlsSurvey.plan.reset')}
            title={t('rtlsSurvey.plan.reset')}
            onClick={() => zoomTo(1)}
          >
            <FitScreenIcon fontSize='small' />
          </IconButton>
        </Box>
      </Box>
      <Box
        data-testid='rtls-survey-viewport'
        ref={viewport}
        sx={{
          minHeight: 320,
          overflow: 'auto',
          border: 1,
          borderColor: 'divider',
          borderRadius: 1,
          ...(narrow
            ? { height: 'clamp(340px, 52vh, 620px)', flex: 'none' }
            : { flex: '1 0 320px' }),
        }}
      >
        <Box sx={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
          <SurveyPlan
            key={layer}
            layer={layer}
            anchors={anchors}
            sketch={sketch}
            survey={survey}
            nameOf={nameOf}
            fitTransformOf={fitTransformOf}
            profile={profile}
            onMove={onMove}
          />
        </Box>
      </Box>
      <Typography variant='caption' color='textSecondary'>
        {t(`rtlsSurvey.plan.${hint}`)}
      </Typography>
      <Box
        component='details'
        sx={{
          typography: 'body2',
          '& summary': { cursor: 'pointer', fontWeight: 600 },
        }}
      >
        <summary>{t('rtlsSurvey.elevation.title')}</summary>
        <Box sx={{ overflowX: 'auto' }}>
          <Box sx={{ minWidth: 480, maxWidth: 780, mx: 'auto' }}>
            <SurveyElevation
              entries={elevation}
              sketch={sketch}
              nameOf={nameOf}
            />
          </Box>
        </Box>
        <Typography variant='caption' color='textSecondary'>
          {t('rtlsSurvey.elevation.caption')}
        </Typography>
      </Box>
    </Box>
  );
};

export default SurveyViews;
