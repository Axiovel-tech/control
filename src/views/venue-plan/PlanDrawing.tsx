/**
 * @file The venue plan drawn the way the map shows it: the plan's declared
 * cell north up and cell east to the right. Over it goes what is known about
 * the cell: the anchors the survey profile planned (rings) and where the
 * survey found them (dots), the reference points the operator measured
 * (crosses) and the last located spot. A line joins each drawn spot to where
 * the cell says it is, labelled with the gap in centimetres.
 */

import { useTheme } from '@mui/material/styles';

import { pillarOutline } from '~/features/venue-plan/geometry';
import type { RtlsSurveyProfileAnchor } from '~/features/rtls/survey-profile';
import { cellToPlan, planToCell } from '~/features/venue-plan/registration';
import type { VenuePlanPairWithResidual } from '~/features/venue-plan/selectors';
import type {
  CellPoint,
  PlanPoint,
  Registration,
  VenuePlan,
} from '~/features/venue-plan/types';

import { toCm } from './format';

type PlanDrawingProps = {
  plan: VenuePlan;
  planned?: RtlsSurveyProfileAnchor[];
  pairs: VenuePlanPairWithResidual[];
  registration?: Registration;
  located?: CellPoint;
};

/** A point on the drawing, SVG coordinates: x right, y down. */
type DrawnPoint = [number, number];

/** Gaps smaller than this are not labelled, metres. */
const LABELLED_GAP = 0.02;

const MARGIN = 1;

/**
 * Turns plan points so that the plan's declared cell north points up and
 * cell east to the right, without moving the plan origin.
 */
const northUp = ([nx, ny]: PlanPoint) => {
  const length = Math.hypot(nx, ny);
  const axes: Registration = {
    origin: [0, 0],
    north: [nx / length, ny / length],
  };
  return (point: PlanPoint): DrawnPoint => {
    const { north, east } = planToCell(axes, point);
    return [east, -north];
  };
};

const pointsOf = (points: DrawnPoint[]): string =>
  points.map(([x, y]) => `${x},${y}`).join(' ');

const boundsOf = (points: DrawnPoint[]) => {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    minX: Math.min(...xs) - MARGIN,
    maxX: Math.max(...xs) + MARGIN,
    minY: Math.min(...ys) - MARGIN,
    maxY: Math.max(...ys) + MARGIN,
  };
};

/**
 * The planned anchors by spot, a floor anchor and the one above it sharing
 * one, each spot labelled with its slots as the survey panel names them.
 */
const anchorSpots = (planned: RtlsSurveyProfileAnchor[]) => {
  const spots = new Map<string, { plan: PlanPoint; label: string }>();
  for (const { slot, plan } of planned) {
    const key = plan.join(',');
    const spot = spots.get(key);
    spots.set(key, {
      plan,
      label: spot === undefined ? `A${slot}` : `${spot.label} · A${slot}`,
    });
  }

  return [...spots.values()];
};

/**
 * Which way cell north points on the drawing: the fitted direction, given
 * as a drawn unit vector; straight up while the fit agrees with the plan.
 */
const NorthArrow = ({
  at,
  direction: [dx, dy],
  length,
  color,
}: {
  at: DrawnPoint;
  direction: DrawnPoint;
  length: number;
  color: string;
}) => {
  const tip: DrawnPoint = [
    at[0] + (dx * length) / 2,
    at[1] + (dy * length) / 2,
  ];
  const head = length / 4;
  const barb = (side: number): DrawnPoint => [
    tip[0] - dx * head - dy * side * (head / 2),
    tip[1] - dy * head + dx * side * (head / 2),
  ];

  return (
    <g data-testid='venue-plan-drawing-north'>
      <line
        x1={at[0] - (dx * length) / 2}
        y1={at[1] - (dy * length) / 2}
        x2={tip[0]}
        y2={tip[1]}
        stroke={color}
        strokeWidth={length / 20}
      />
      <polygon points={pointsOf([tip, barb(1), barb(-1)])} fill={color} />
      <text
        x={tip[0] + dx * head * 1.6}
        y={tip[1] + dy * head * 1.6}
        fontSize={head * 1.6}
        textAnchor='middle'
        dominantBaseline='central'
        fill={color}
      >
        N
      </text>
    </g>
  );
};

type Gap = {
  key: string;
  /** A surveyed anchor (a dot) rather than a reference point (a cross). */
  anchor: boolean;
  from: DrawnPoint;
  to: DrawnPoint;
  residual?: number;
};

const PlanDrawing = ({
  plan,
  planned,
  pairs,
  registration,
  located,
}: PlanDrawingProps) => {
  const theme = useTheme();
  const draw = northUp(plan.cellNorth);
  const gaps: Gap[] =
    registration === undefined
      ? []
      : pairs.map(({ key, source, plan: drawn, cell, residual }) => ({
          key,
          anchor: source === 'anchor',
          from: draw(drawn),
          to: draw(cellToPlan(registration, cell)),
          residual,
        }));
  const locatedAt =
    registration === undefined || located === undefined
      ? undefined
      : draw(cellToPlan(registration, located));
  const spots = anchorSpots(planned ?? []).map(({ label, plan: point }) => ({
    label,
    at: draw(point),
  }));
  const walls = plan.walls.map(draw);
  const { minX, maxX, minY, maxY } = boundsOf([
    ...walls,
    ...spots.map(({ at }) => at),
    ...gaps.map(({ to }) => to),
    ...(locatedAt === undefined ? [] : [locatedAt]),
  ]);
  const unit = Math.max(maxX - minX, maxY - minY);
  const north = draw(registration?.north ?? plan.cellNorth);
  const northLength = Math.hypot(north[0], north[1]);
  const line = unit * 0.003;
  const font = unit * 0.022;
  const dot = unit * 0.008;
  const ink = theme.palette.text.primary;
  const muted = theme.palette.text.secondary;
  const accent = theme.palette.primary.main;
  const warning = theme.palette.warning.main;

  return (
    <svg
      data-testid='venue-plan-drawing'
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      style={{
        width: '100%',
        maxHeight: 420,
        flexShrink: 0,
        display: 'block',
      }}
    >
      <polygon
        points={pointsOf(walls)}
        fill={theme.palette.action.hover}
        stroke={ink}
        strokeWidth={line * 2}
      />
      {plan.lines.map(({ points }, index) => (
        <polyline
          key={index}
          points={pointsOf(points.map(draw))}
          fill='none'
          stroke={muted}
          strokeWidth={line}
          strokeDasharray={`${unit * 0.01} ${unit * 0.008}`}
        />
      ))}
      {plan.openings.map(({ kind, from, to }, index) => {
        const [x1, y1] = draw(from);
        const [x2, y2] = draw(to);
        return (
          <line
            key={index}
            data-testid={`venue-plan-drawing-opening-${kind}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={kind === 'entrance' ? accent : theme.palette.text.disabled}
            strokeWidth={line * (kind === 'entrance' ? 5 : 3)}
          />
        );
      })}
      <NorthArrow
        at={[(minX + maxX) / 2, (minY + maxY) / 2]}
        direction={[north[0] / northLength, north[1] / northLength]}
        length={unit * 0.08}
        color={muted}
      />
      {plan.pillars.map((pillar) => {
        const outline = pillarOutline(pillar).map(draw);
        const [x] = draw(pillar.center);
        const top = Math.min(...outline.map(([, y]) => y));
        return (
          <g key={pillar.id}>
            <polygon
              points={pointsOf(outline)}
              fill={theme.palette.action.selected}
              stroke={ink}
              strokeWidth={line}
            />
            <text
              x={x}
              y={top - font * 0.4}
              fontSize={font}
              textAnchor='middle'
              fill={ink}
            >
              {pillar.id}
            </text>
          </g>
        );
      })}
      {spots.map(({ label, at: [x, y] }) => (
        <g key={label}>
          <circle
            cx={x}
            cy={y}
            r={dot * 1.6}
            fill='none'
            stroke={muted}
            strokeWidth={line}
          />
          <text
            x={x + dot * 2}
            y={y - dot * 2}
            fontSize={font * 0.8}
            fill={muted}
          >
            {label}
          </text>
        </g>
      ))}
      {gaps.map(({ key, anchor, from, to, residual }) => (
        <g key={key} data-testid={`venue-plan-gap-${key}`}>
          <line
            x1={from[0]}
            y1={from[1]}
            x2={to[0]}
            y2={to[1]}
            stroke={warning}
            strokeWidth={line}
          />
          {anchor ? (
            <circle cx={to[0]} cy={to[1]} r={dot} fill={accent} />
          ) : (
            <path
              d={`M ${to[0] - dot * 1.5} ${to[1]} h ${dot * 3} M ${to[0]} ${to[1] - dot * 1.5} v ${dot * 3}`}
              stroke={accent}
              strokeWidth={line * 2}
            />
          )}
          {residual !== undefined && residual >= LABELLED_GAP && (
            <text
              x={(from[0] + to[0]) / 2 + dot}
              y={(from[1] + to[1]) / 2 + font}
              fontSize={font * 0.8}
              fill={warning}
            >
              {`${toCm(residual)} cm`}
            </text>
          )}
        </g>
      ))}
      {locatedAt !== undefined && (
        <circle
          data-testid='venue-plan-drawing-located'
          cx={locatedAt[0]}
          cy={locatedAt[1]}
          r={dot * 2.5}
          fill='none'
          stroke={accent}
          strokeWidth={line * 2}
        />
      )}
    </svg>
  );
};

export default PlanDrawing;
