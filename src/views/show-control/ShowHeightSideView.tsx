/**
 * @file The picture of the show height dialog (`sideView`).
 */

import Box from '@mui/material/Box';
import { alpha, useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { PAD_CHECK_M, PAD_MARGIN_M } from '~/features/show-height/constants';
import type {
  PlannedPad,
  ShowHeightEvaluation,
} from '~/features/show-height/evaluate';
import {
  centimetres,
  metres,
  signedCentimetres,
} from '~/features/show-height/labels';
import {
  type SideViewDrone,
  type SideViewGroup,
  sideView,
} from '~/features/show-height/side-view';

const WIDTH = 840;
const HEIGHT = 300;
/** Room for the scale, the labels of the lines, the drones' names, the groups. */
const LEFT = 88;
const RIGHT = 132;
const TOP = 44;
const BOTTOM = 62;
const FONT = 13;

/** How strongly the bands where drones may stand are filled. */
const BAND_OPACITY = 0.2;

/** Drones closer than this only get a name when something is wrong. */
const MIN_PITCH_FOR_NAMES = 26;

type Scale = (height: number) => number;

const DroneMark = ({
  drone,
  half,
  named,
  y,
}: {
  drone: SideViewDrone;
  half: number;
  named: boolean;
  y: Scale;
}) => {
  const { palette } = useTheme();
  const { error, height, state, uavId, x } = drone;
  const color = {
    inside: palette.success.main,
    check: palette.warning.main,
    outside: palette.error.main,
    unread: palette.text.disabled,
  }[state];
  const feet = y(height);
  const off = state === 'outside' || state === 'check';
  const tooLow = off && error !== undefined && error < 0;
  const label =
    off && error !== undefined
      ? `${uavId}: ${signedCentimetres(error)} cm`
      : uavId;
  return (
    <g data-uav={uavId} data-state={state} stroke={color} fill={color}>
      <line
        x1={x - half}
        x2={x + half}
        y1={feet - 8}
        y2={feet - 8}
        strokeWidth={2}
      />
      {[-half, half].map((arm) => (
        <g key={arm}>
          <line
            x1={x + arm - half * 0.45}
            x2={x + arm + half * 0.45}
            y1={feet - 12}
            y2={feet - 12}
            strokeWidth={2}
          />
          <line
            x1={x + arm}
            x2={x + arm}
            y1={feet - 12}
            y2={feet}
            strokeWidth={1.5}
          />
        </g>
      ))}
      <circle
        cx={x}
        cy={feet - 8}
        r={half * 0.45}
        fill={state === 'unread' ? palette.background.paper : color}
      />
      {(named || off) && (
        <text
          x={x}
          // away from the neighbours, which stand at the right height
          y={tooLow ? feet + 15 : feet - 19}
          fontSize={FONT}
          fontWeight={off ? 700 : 400}
          textAnchor='middle'
          fill={off ? color : palette.text.primary}
          stroke={palette.background.paper}
          strokeWidth={3}
          strokeOpacity={0.7}
          paintOrder='stroke'
        >
          {label}
        </text>
      )}
    </g>
  );
};

/** One height group: its planned pad, where its drones may stand, its label. */
const GroupMark = ({
  group,
  stage,
  y,
}: {
  group: SideViewGroup;
  stage: number;
  y: Scale;
}) => {
  const { palette } = useTheme();
  const { allowed, left, offset, onPad, pad, planned, right } = group;
  const bands = [
    { band: allowed, color: palette.warning.main },
    { band: onPad, color: palette.success.main },
  ];
  const width = right - left;
  return (
    <g data-pad={pad}>
      {planned > stage && (
        <rect
          x={left}
          y={y(planned)}
          width={width}
          height={y(stage) - y(planned)}
          fill={palette.action.selected}
          stroke={palette.divider}
        />
      )}
      {bands.map(
        ({ band, color }) =>
          band && (
            <rect
              key={color}
              x={left}
              y={y(band.to)}
              width={width}
              height={y(band.from) - y(band.to)}
              fill={color}
              fillOpacity={BAND_OPACITY}
            />
          )
      )}
      <line
        x1={left}
        x2={right}
        y1={y(planned)}
        y2={y(planned)}
        stroke={palette.text.primary}
        strokeWidth={2}
      />
      <text
        x={(left + right) / 2}
        fontSize={FONT}
        textAnchor='middle'
        fill={palette.text.primary}
      >
        <tspan x={(left + right) / 2} y={HEIGHT - 24}>
          {`${metres(pad)} m`}
        </tspan>
        {offset !== undefined && (
          <tspan x={(left + right) / 2} y={HEIGHT - 6} fontWeight={600}>
            {`${signedCentimetres(offset)} cm`}
          </tspan>
        )}
      </text>
    </g>
  );
};

const LegendMark = ({ color, height }: { color: string; height: number }) => (
  <Box
    component='span'
    sx={{
      bgcolor: color,
      display: 'inline-block',
      height,
      mr: 0.75,
      verticalAlign: 'middle',
      width: 20,
    }}
  />
);

const Legend = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  return (
    <Typography
      variant='caption'
      color='textSecondary'
      sx={{ display: 'flex', gap: 3, justifyContent: 'center', pt: 0.5 }}
    >
      <span>
        <LegendMark color={palette.text.primary} height={2} />
        {t('showHeight.sideView.planned')}
      </span>
      <span>
        <LegendMark
          color={alpha(palette.success.main, BAND_OPACITY)}
          height={12}
        />
        {t('showHeight.sideView.onPad', { cm: centimetres(PAD_CHECK_M) })}
      </span>
      <span>
        <LegendMark
          color={alpha(palette.warning.main, BAND_OPACITY)}
          height={12}
        />
        {t('showHeight.sideView.allowed', { cm: centimetres(PAD_MARGIN_M) })}
      </span>
    </Typography>
  );
};

type ShowHeightSideViewProps = {
  pads: PlannedPad[];
  evaluation?: ShowHeightEvaluation;
  /** `undefined` when the hall floor is unknown. */
  stageHeight: number | undefined;
};

const ShowHeightSideView = ({
  pads,
  evaluation,
  stageHeight,
}: ShowHeightSideViewProps) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  if (pads.length === 0) {
    return null;
  }

  const plotWidth = WIDTH - LEFT - RIGHT;
  const { bottom, groups, hasFloor, pitch, stage, ticks, top } = sideView(
    pads,
    evaluation,
    stageHeight,
    plotWidth
  );
  const y: Scale = (height) =>
    HEIGHT -
    BOTTOM -
    ((height - bottom) / (top - bottom)) * (HEIGHT - BOTTOM - TOP);
  const muted = palette.text.secondary;

  return (
    <>
      <svg
        data-testid='show-height-dialog.side-view'
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width='100%'
        role='img'
        aria-label={t('showHeight.sideView.label')}
        style={{ display: 'block', fontVariantNumeric: 'tabular-nums' }}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={LEFT - 8}
              x2={WIDTH - RIGHT + 8}
              y1={y(tick)}
              y2={y(tick)}
              stroke={palette.divider}
            />
            <text
              x={LEFT - 14}
              y={y(tick) + 4}
              fontSize={FONT}
              textAnchor='end'
              fill={muted}
            >
              {`${metres(tick)} m`}
            </text>
          </g>
        ))}

        {hasFloor && (
          <rect
            x={LEFT - 8}
            y={y(stage)}
            width={plotWidth + 16}
            height={y(0) - y(stage)}
            fill={palette.action.hover}
          />
        )}
        <line
          x1={LEFT - 8}
          x2={WIDTH - RIGHT + 8}
          y1={y(stage)}
          y2={y(stage)}
          stroke={palette.info.main}
          strokeWidth={2}
          strokeDasharray='6 4'
        />
        <text
          x={WIDTH - RIGHT + 14}
          y={y(stage) - 4}
          fontSize={FONT}
          fill={palette.info.main}
        >
          {t(
            hasFloor ? 'showHeight.sideView.stage' : 'showHeight.sideView.zero'
          )}
        </text>
        {hasFloor && (
          <>
            <line
              x1={LEFT - 8}
              x2={WIDTH - RIGHT + 8}
              y1={y(0) + 2}
              y2={y(0) + 2}
              stroke={muted}
              strokeWidth={4}
            />
            <text
              x={WIDTH - RIGHT + 14}
              y={y(0) + 13}
              fontSize={FONT}
              fill={muted}
            >
              {t('showHeight.sideView.floor')}
            </text>
          </>
        )}

        <text fontSize={FONT} textAnchor='end' fill={muted}>
          <tspan x={LEFT - 14} y={HEIGHT - 24}>
            {t('showHeight.sideView.pad')}
          </tspan>
          {groups.some(({ offset }) => offset !== undefined) && (
            <tspan x={LEFT - 14} y={HEIGHT - 6}>
              {t('showHeight.sideView.offset')}
            </tspan>
          )}
        </text>
        <g transform={`translate(${LEFT} 0)`}>
          {groups.map((group) => (
            <GroupMark key={group.pad} group={group} stage={stage} y={y} />
          ))}
          {groups.flatMap(({ drones }) =>
            drones.map((drone) => (
              <DroneMark
                key={drone.uavId}
                drone={drone}
                half={Math.min(9, pitch * 0.32)}
                named={pitch >= MIN_PITCH_FOR_NAMES}
                y={y}
              />
            ))
          )}
        </g>
      </svg>
      <Legend />
    </>
  );
};

export default ShowHeightSideView;
