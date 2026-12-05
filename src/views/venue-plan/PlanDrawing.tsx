/**
 * @file The venue plan drawn in plan coordinates, x right and y up, with
 * what is known about the cell over it: the anchors the survey profile
 * planned (rings) and where the survey found them (dots), the reference
 * points the operator measured (crosses) and the last located spot. A line
 * joins each drawn spot to where the cell says it is, labelled with the gap
 * in centimetres.
 */

import { useTheme } from '@mui/material/styles';
import type React from 'react';
import { useRef } from 'react';

import { pillarOutline } from '~/features/venue-plan/geometry';
import type { RtlsSurveyProfileAnchor } from '~/features/rtls/survey-profile';
import { cellToPlan } from '~/features/venue-plan/registration';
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
  /** The first end of an opening being added. */
  pending?: PlanPoint;
  /** Called with the plan point clicked; the drawing is not clickable without it. */
  onPick?: (point: PlanPoint) => void;
};

/** Gaps smaller than this are not labelled, metres. */
const LABELLED_GAP = 0.02;

const MARGIN = 1;

const polygonPoints = (points: PlanPoint[]): string =>
  points.map(([x, y]) => `${x},${-y}`).join(' ');

const boundsOf = (points: PlanPoint[]) => {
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
 * Which way cell north points on the drawing: the fitted direction, or the
 * plan's declared one while there is no fit.
 */
const NorthArrow = ({
  at,
  north,
  length,
  color,
}: {
  at: PlanPoint;
  north: PlanPoint;
  length: number;
  color: string;
}) => {
  const [nx, ny] = north;
  const tip: PlanPoint = [at[0] + (nx * length) / 2, at[1] + (ny * length) / 2];
  const tail: PlanPoint = [
    at[0] - (nx * length) / 2,
    at[1] - (ny * length) / 2,
  ];
  const head = length / 4;
  const barb = (side: number): PlanPoint => [
    tip[0] - nx * head + ny * side * (head / 2),
    tip[1] - ny * head - nx * side * (head / 2),
  ];

  return (
    <g data-testid='venue-plan-drawing-north'>
      <line
        x1={tail[0]}
        y1={-tail[1]}
        x2={tip[0]}
        y2={-tip[1]}
        stroke={color}
        strokeWidth={length / 20}
      />
      <polygon points={polygonPoints([tip, barb(1), barb(-1)])} fill={color} />
      <text
        x={tip[0] + nx * head * 1.6}
        y={-(tip[1] + ny * head * 1.6)}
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
  from: PlanPoint;
  to: PlanPoint;
  residual?: number;
};

const PlanDrawing = ({
  plan,
  planned,
  pairs,
  registration,
  located,
  pending,
  onPick,
}: PlanDrawingProps) => {
  const theme = useTheme();
  const svgRef = useRef<SVGSVGElement>(null);
  const gaps: Gap[] =
    registration === undefined
      ? []
      : pairs.map(({ key, source, plan: drawn, cell, residual }) => ({
          key,
          anchor: source === 'anchor',
          from: drawn,
          to: cellToPlan(registration, cell),
          residual,
        }));
  const locatedOnPlan =
    registration === undefined || located === undefined
      ? undefined
      : cellToPlan(registration, located);
  const { minX, maxX, minY, maxY } = boundsOf([
    ...plan.walls,
    ...(planned ?? []).map(({ plan: point }) => point),
    ...gaps.map(({ to }) => to),
    ...(locatedOnPlan === undefined ? [] : [locatedOnPlan]),
  ]);
  const unit = Math.max(maxX - minX, maxY - minY);
  const declaredLength = Math.hypot(plan.cellNorth[0], plan.cellNorth[1]);
  const north: PlanPoint | undefined =
    registration?.north ??
    (declaredLength > 0
      ? [plan.cellNorth[0] / declaredLength, plan.cellNorth[1] / declaredLength]
      : undefined);
  const line = unit * 0.003;
  const font = unit * 0.022;
  const dot = unit * 0.008;
  const ink = theme.palette.text.primary;
  const muted = theme.palette.text.secondary;
  const accent = theme.palette.primary.main;
  const warning = theme.palette.warning.main;

  const handleClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM()?.inverse();
    if (onPick === undefined || svg === null || matrix === undefined) {
      return;
    }

    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix
    );
    onPick([point.x, -point.y]);
  };

  return (
    <svg
      ref={svgRef}
      data-testid='venue-plan-drawing'
      viewBox={`${minX} ${-maxY} ${maxX - minX} ${maxY - minY}`}
      style={{
        width: '100%',
        maxHeight: 420,
        flexShrink: 0,
        display: 'block',
        cursor: onPick ? 'crosshair' : undefined,
      }}
      onClick={handleClick}
    >
      <polygon
        points={polygonPoints(plan.walls)}
        fill={theme.palette.action.hover}
        stroke={ink}
        strokeWidth={line * 2}
      />
      {plan.lines.map(({ points }, index) => (
        <polyline
          key={index}
          points={polygonPoints(points)}
          fill='none'
          stroke={muted}
          strokeWidth={line}
          strokeDasharray={`${unit * 0.01} ${unit * 0.008}`}
        />
      ))}
      {plan.openings.map(({ kind, from, to }, index) => (
        <line
          key={index}
          x1={from[0]}
          y1={-from[1]}
          x2={to[0]}
          y2={-to[1]}
          stroke={kind === 'entrance' ? accent : theme.palette.text.disabled}
          strokeWidth={line * (kind === 'entrance' ? 5 : 3)}
        />
      ))}
      {north !== undefined && (
        <NorthArrow
          at={[(minX + maxX) / 2, (minY + maxY) / 2]}
          north={north}
          length={unit * 0.08}
          color={muted}
        />
      )}
      {plan.pillars.map((pillar) => (
        <g key={pillar.id}>
          <polygon
            points={polygonPoints(pillarOutline(pillar))}
            fill={theme.palette.action.selected}
            stroke={ink}
            strokeWidth={line}
          />
          <text
            x={pillar.center[0]}
            y={-pillar.center[1] - Math.max(...pillar.size) / 2 - font * 0.4}
            fontSize={font}
            textAnchor='middle'
            fill={ink}
          >
            {pillar.id}
          </text>
        </g>
      ))}
      {anchorSpots(planned ?? []).map(({ label, plan: [x, y] }) => (
        <g key={label}>
          <circle
            cx={x}
            cy={-y}
            r={dot * 1.6}
            fill='none'
            stroke={muted}
            strokeWidth={line}
          />
          <text
            x={x + dot * 2}
            y={-y - dot * 2}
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
            y1={-from[1]}
            x2={to[0]}
            y2={-to[1]}
            stroke={warning}
            strokeWidth={line}
          />
          {anchor ? (
            <circle cx={to[0]} cy={-to[1]} r={dot} fill={accent} />
          ) : (
            <path
              d={`M ${to[0] - dot * 1.5} ${-to[1]} h ${dot * 3} M ${to[0]} ${-to[1] - dot * 1.5} v ${dot * 3}`}
              stroke={accent}
              strokeWidth={line * 2}
            />
          )}
          {residual !== undefined && residual >= LABELLED_GAP && (
            <text
              x={(from[0] + to[0]) / 2 + dot}
              y={-(from[1] + to[1]) / 2 + font}
              fontSize={font * 0.8}
              fill={warning}
            >
              {`${toCm(residual)} cm`}
            </text>
          )}
        </g>
      ))}
      {locatedOnPlan !== undefined && (
        <circle
          data-testid='venue-plan-drawing-located'
          cx={locatedOnPlan[0]}
          cy={-locatedOnPlan[1]}
          r={dot * 2.5}
          fill='none'
          stroke={accent}
          strokeWidth={line * 2}
        />
      )}
      {pending !== undefined && (
        <circle cx={pending[0]} cy={-pending[1]} r={dot} fill={warning} />
      )}
    </svg>
  );
};

export default PlanDrawing;
