/**
 * @file The picture of the "Adapt to venue" dialog: the drones and the show
 * from above, north up.
 */

import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { getWorstPad } from '~/features/auto-fit/placement';
import type {
  CoordinateSystemFittingProblem,
  ShowPlacement,
} from '~/features/auto-fit/types';
import {
  getConvexHullOfShow,
  getOutdoorShowOrientation,
  getOutdoorShowToWorldCoordinateSystemTransformationObject,
} from '~/features/show/selectors';
import { getVenueOutlinesOnMap } from '~/features/venue-plan/selectors';
import type UAV from '~/model/uav';
import { formatDistance } from '~/utils/formatting';
import { FlatEarthCoordinateSystem, type LonLat } from '~/utils/geography';
import type { Coordinate2D } from '~/utils/math';

const WIDTH = 560;
const HEIGHT = 460;
const MARGIN = 48;
const FONT = 13;

/** Pixels per meter at which a single drone is drawn. */
const MAX_SCALE = 160;

const GRID_STEPS = [0.5, 1, 2, 5, 10, 20, 50, 100];
const MIN_GRID_PITCH = 40;

/** Drones closer together than this, in pixels, are drawn without names. */
const MIN_PITCH_FOR_NAMES = 30;

type Project = (position: LonLat) => Coordinate2D;

/** Scale and center that fit all points in the picture. */
const fitPicture = (points: Coordinate2D[]) => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  return {
    center: [(left + right) / 2, (top + bottom) / 2],
    scale: Math.min(
      (WIDTH - 2 * MARGIN) / (right - left || 1),
      (HEIGHT - 2 * MARGIN) / (bottom - top || 1),
      MAX_SCALE
    ),
  };
};

const smallestDistance = (points: Coordinate2D[]) =>
  Math.min(
    ...points.flatMap(([x, y], index) =>
      points.slice(index + 1).map(([x2, y2]) => Math.hypot(x - x2, y - y2))
    )
  );

const toPoints = (positions: LonLat[], project: Project) =>
  positions.map((position) => project(position).join(',')).join(' ');

type PadMarkProps = Readonly<{
  at: Coordinate2D;
  color: string;
  dashed?: boolean;
  orientation: number;
  size: number;
}>;

const PadMark = ({ at, color, dashed, orientation, size }: PadMarkProps) => (
  <rect
    x={at[0] - size / 2}
    y={at[1] - size / 2}
    width={size}
    height={size}
    fill='none'
    stroke={color}
    strokeWidth={dashed ? 1 : 2}
    strokeDasharray={dashed ? '3 3' : undefined}
    transform={`rotate(${orientation} ${at.join(' ')})`}
  />
);

/** Tells the takeoff positions of the preview from the current ones. */
export const PadLegend = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  return (
    <Typography variant='caption' color='textSecondary'>
      {[
        {
          color: palette.info.main,
          dashed: false,
          label: t('adaptToVenueDialog.preview.after'),
        },
        {
          color: palette.text.disabled,
          dashed: true,
          label: t('adaptToVenueDialog.preview.now'),
        },
      ].map(({ color, dashed, label }) => (
        <Box
          key={label}
          component='span'
          sx={{ mr: 1.5, whiteSpace: 'nowrap' }}
        >
          <svg
            width={14}
            height={14}
            style={{ marginRight: 4, verticalAlign: 'middle' }}
          >
            <PadMark
              at={[7, 7]}
              color={color}
              dashed={dashed}
              orientation={0}
              size={12}
            />
          </svg>
          {label}
        </Box>
      ))}
    </Typography>
  );
};

type Props = Readonly<{
  leftOut: ReadonlySet<UAV['id']>;
  /** Where the show would be; undefined if there is no drone to put it on */
  placement?: ShowPlacement;
  problem: CoordinateSystemFittingProblem;
  /** Whether to show all of the show and the hall, not the takeoff area only */
  wholeShow: boolean;
  onToggleDrone: (uavId: UAV['id']) => void;
}>;

const AdaptToVenuePreview = ({
  leftOut,
  placement,
  problem,
  wholeShow,
  onToggleDrone,
}: Props) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const gridId = useId();
  const hull = useSelector(getConvexHullOfShow);
  const current = useSelector(
    getOutdoorShowToWorldCoordinateSystemTransformationObject
  );
  const currentOrientation = useSelector(getOutdoorShowOrientation);
  const venue = useSelector(getVenueOutlinesOnMap);

  const { takeoffCoordinates, uavGPSCoordinates, uavIds } = problem;
  if (uavIds.length === 0) {
    return null;
  }

  const frame = new FlatEarthCoordinateSystem({ origin: uavGPSCoordinates[0] });
  const toMeters: Project = (position) => {
    const [north, east] = frame.fromLonLat(position);
    return [east, -north];
  };
  const show =
    placement &&
    new FlatEarthCoordinateSystem({
      origin: placement.origin,
      orientation: placement.orientation,
      type: 'nwu',
    });
  const showOutline = show ? hull.map((point) => show.toLonLat(point)) : [];
  const pads = placement?.pads ?? [];
  const { center, scale } = fitPicture(
    [
      ...uavGPSCoordinates,
      ...pads.map(({ position }) => position),
      ...(wholeShow ? [...showOutline, ...(venue?.[0] ?? [])] : []),
    ].map(toMeters)
  );
  const project: Project = (position) => {
    const [x, y] = toMeters(position);
    return [
      (x - center[0]) * scale + WIDTH / 2,
      (y - center[1]) * scale + HEIGHT / 2,
    ];
  };

  const step =
    GRID_STEPS.find((candidate) => candidate * scale >= MIN_GRID_PITCH) ??
    GRID_STEPS.at(-1)!;
  const [gridX, gridY] = project(placement?.origin ?? uavGPSCoordinates[0]);
  const padPitch =
    smallestDistance(pads.map(({ position }) => project(position))) || 1;
  const padSize = Math.max(8, Math.min(28, padPitch * 0.4));
  const dronePositions = new Map(
    uavIds.map((uavId, index) => [uavId, project(uavGPSCoordinates[index])])
  );
  const named =
    smallestDistance([...dronePositions.values()]) >= MIN_PITCH_FOR_NAMES;
  const worst = placement && getWorstPad(placement);
  const assigned = new Set(pads.map(({ uavId }) => uavId));

  return (
    <svg
      data-testid='adapt-to-venue-dialog.preview'
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width='100%'
      role='group'
      aria-label={t('adaptToVenueDialog.preview.label')}
      style={{
        background: palette.background.default,
        borderRadius: 4,
        display: 'block',
        fontVariantNumeric: 'tabular-nums',
        userSelect: 'none',
      }}
    >
      <pattern
        id={gridId}
        x={gridX}
        y={gridY}
        width={step * scale}
        height={step * scale}
        patternUnits='userSpaceOnUse'
      >
        <path
          d={`M${step * scale} 0H0V${step * scale}`}
          fill='none'
          stroke={palette.divider}
        />
      </pattern>
      <rect width={WIDTH} height={HEIGHT} fill={`url(#${gridId})`} />

      {venue?.map((outline, index) => (
        <polygon
          key={index}
          points={toPoints(outline, project)}
          fill={index === 0 ? 'none' : palette.text.disabled}
          stroke={palette.text.secondary}
          strokeWidth={2}
        />
      ))}

      <polygon
        data-testid='adapt-to-venue-dialog.show-outline'
        points={toPoints(showOutline, project)}
        fill={palette.info.main}
        fillOpacity={0.08}
        stroke={palette.info.main}
        strokeOpacity={0.6}
      />

      {show && (
        <g strokeWidth={2} fontSize={FONT} fontWeight={600}>
          {(
            [
              ['X', [1, 0], palette.error.main],
              ['Y', [0, 1], palette.success.main],
            ] as Array<[string, Coordinate2D, string]>
          ).map(([name, [x, y], color]) => {
            const length = 44 / scale;
            const [x1, y1] = project(show.toLonLat([0, 0]));
            const [x2, y2] = project(show.toLonLat([x * length, y * length]));
            return (
              <g key={name} stroke={color} fill={color}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} />
                <text
                  x={x2 + (x2 - x1) * 0.2}
                  y={y2 + (y2 - y1) * 0.2}
                  dominantBaseline='central'
                  stroke='none'
                  textAnchor='middle'
                >
                  {name}
                </text>
              </g>
            );
          })}
        </g>
      )}

      {current &&
        takeoffCoordinates.map((position, index) => (
          <PadMark
            key={index}
            dashed
            at={project(current.toLonLat(position))}
            color={palette.text.disabled}
            orientation={currentOrientation}
            size={padSize}
          />
        ))}

      {pads.map(({ position, slot, uavId }) => {
        const at = project(position);
        const drone =
          uavId === undefined ? undefined : dronePositions.get(uavId);
        return (
          <g key={slot} data-slot={slot} data-uav={uavId}>
            <PadMark
              at={at}
              color={drone ? palette.info.main : palette.warning.main}
              orientation={placement!.orientation}
              size={padSize}
            />
            {drone && (
              <line
                x1={at[0]}
                y1={at[1]}
                x2={drone[0]}
                y2={drone[1]}
                stroke={palette.warning.main}
                strokeWidth={2}
              />
            )}
          </g>
        );
      })}

      {[...dronePositions].map(([uavId, [x, y]]) => {
        const isLeftOut = leftOut.has(uavId);
        const color = assigned.has(uavId)
          ? palette.success.main
          : palette.text.secondary;
        const toggle = () => {
          onToggleDrone(uavId);
        };
        return (
          <g
            key={uavId}
            data-testid={`adapt-to-venue-dialog.drone-${uavId}`}
            aria-label={uavId}
            aria-pressed={!isLeftOut}
            role='button'
            style={{ cursor: 'pointer' }}
            tabIndex={0}
            onClick={toggle}
            // the focus ring is for the keyboard only
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                toggle();
              }
            }}
          >
            <title>
              {t(
                isLeftOut
                  ? 'adaptToVenueDialog.preview.useDrone'
                  : 'adaptToVenueDialog.preview.leaveOutDrone',
                { uavId }
              )}
            </title>
            <circle cx={x} cy={y} r={14} fill='transparent' />
            <circle
              cx={x}
              cy={y}
              r={6}
              fill={isLeftOut ? palette.background.default : color}
              stroke={color}
              strokeWidth={2}
            />
            {(named || uavId === worst?.uavId) && (
              <text
                x={x}
                y={y - 12}
                fontSize={FONT}
                textAnchor='middle'
                fill={isLeftOut ? color : palette.text.primary}
                paintOrder='stroke'
                stroke={palette.background.default}
                strokeWidth={3}
                textDecoration={isLeftOut ? 'line-through' : undefined}
              >
                {uavId}
                {uavId === worst?.uavId && (
                  <tspan fill={palette.warning.main} fontWeight={600}>
                    {`  ${formatDistance(worst.distance!, 1)}`}
                  </tspan>
                )}
              </text>
            )}
          </g>
        );
      })}

      <g
        fontSize={FONT}
        fill={palette.text.secondary}
        paintOrder='stroke'
        stroke={palette.background.default}
        strokeWidth={3}
      >
        <text x={12} y={22}>
          {t('adaptToVenueDialog.preview.north')}
        </text>
        <text x={12} y={HEIGHT - 12}>
          {t('adaptToVenueDialog.preview.grid', { step })}
        </text>
      </g>
    </svg>
  );
};

export default AdaptToVenuePreview;
