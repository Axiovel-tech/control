/**
 * @file The top view of the survey page: every online anchor of the cell as
 * a marker the operator drags to where it roughly stands, the declared X and
 * Y axes, the anchor that initiates the running step, and the fitted
 * positions drawn over the sketch.
 *
 * North is up and east right, in metres, like the positions view. The fit
 * arrives in the declared frame and is drawn with the turn and shift it was
 * calculated under, so it lands on the drawing it was made from and stays
 * there while the operator edits the sketch.
 *
 * Anchors that stand right above other anchors share a spot in a top view.
 * Each height group therefore has a marker of its own (a dot for the lowest,
 * a wider ring for each group above) and its own corner for the label.
 *
 * A loaded profile is drawn with the same turn and shift as the fit.
 */

import { useTheme } from '@mui/material/styles';
import type React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  boundsOfPoints,
  getGridLines,
  getGridStep,
  type NePoint,
  scenePointFromClient,
  type SceneBounds,
} from '~/features/rtls/pos-view-utils';
import { type FrameTransform, fromFrame } from '~/features/rtls/survey-frame';
import { type RtlsSurvey } from '~/features/rtls/survey-messages';
import { type RtlsSurveyProfilePage } from '~/features/rtls/survey-profile-page';
import {
  planAxes,
  TIER_LABELS,
  tierOf,
  tierRadius,
} from '~/features/rtls/survey-plan';
import {
  planMarkers,
  roundCm,
  type RtlsSurveyAnchor,
  type RtlsSurveySketch,
  withAnchorMoved,
} from '~/features/rtls/survey-sketch';

import { type AnchorNamer, centimetres, groupColor } from './labels';
import SurveyProfileOverlay from './SurveyProfileOverlay';

export type SurveyPlanLayer = 'overlay' | 'measured' | 'planned';

type SurveyPlanProps = {
  anchors: RtlsSurveyAnchor[];
  sketch: RtlsSurveySketch;
  survey?: RtlsSurvey;
  nameOf: AnchorNamer;
  /** How the held fit is drawn on the given sketch (`heldFitTransform`). */
  fitTransformOf: (sketch: RtlsSurveySketch) => FrameTransform;
  /** The profile loaded into the cell. */
  profile?: RtlsSurveyProfilePage;
  /** Only the overlay edits the sketch. The two isolated views are read-only. */
  layer?: SurveyPlanLayer;
  onMove: (id: string, point: NePoint) => void;
};

/** Where the profile plans each anchor, on the plan. */
const plannedOnPlan = (
  profile: RtlsSurveyProfilePage | undefined,
  transform: FrameTransform
): Record<string, NePoint> =>
  Object.fromEntries(
    Object.entries(profile?.planned ?? {}).map(([id, point]) => [
      id,
      fromFrame(transform, point),
    ])
  );

// Keep the scale isotropic and leave room for labels and grid ticks even
// at the smallest panel size. The full canvas remains usable for dragging.
const canvasBounds = (points: NePoint[], width: number, height: number) => {
  if (width < 180 || height < 180)
    return boundsOfPoints(points, { margin: 1.5, minSpan: 6 });
  const box = boundsOfPoints(points, { margin: 0, minSpan: 3 });
  if (!box) return undefined;
  const centreX = (box.maxEast + box.minEast) / 2;
  const centreY = (box.maxNorth + box.minNorth) / 2;
  const metresPerPixel = Math.max(
    (box.maxEast - box.minEast) / (width - 130),
    (box.maxNorth - box.minNorth) / (height - 100)
  );
  return {
    minEast: centreX - (width * metresPerPixel) / 2,
    maxEast: centreX + (width * metresPerPixel) / 2,
    minNorth: centreY - (height * metresPerPixel) / 2,
    maxNorth: centreY + (height * metresPerPixel) / 2,
  };
};

/** A square standing on a corner, `half` from its centre to each corner. */
const diamond = (cx: number, cy: number, half: number): string =>
  `${cx},${cy - half} ${cx + half},${cy} ${cx},${cy + half} ${cx - half},${cy}`;

const SurveyPlan = ({
  anchors,
  sketch,
  survey,
  nameOf,
  fitTransformOf,
  profile,
  layer = 'overlay',
  onMove,
}: SurveyPlanProps) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!svg || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) =>
      setSize(entry.contentRect)
    );
    observer.observe(svg);
    return () => observer.disconnect();
  }, [svg]);
  const editing = layer === 'overlay';
  // the marker being dragged and where; the scene holds still meanwhile
  const [drag, setDrag] = useState<{
    id: string;
    point: NePoint;
    moved: boolean;
    bounds: SceneBounds;
  }>();

  const drawn =
    drag === undefined ? sketch : withAnchorMoved(sketch, drag.id, drag.point);
  const transform = fitTransformOf(drawn);
  const fit = survey?.fit;
  const found = Object.fromEntries(
    Object.entries(fit?.anchors ?? {}).map(([id, anchor]) => [
      id,
      fromFrame(transform, anchor),
    ])
  );
  const planned = plannedOnPlan(profile, transform);
  const swapFound = profile?.comparison?.swapped !== undefined;
  // a committed fit is where the anchors are: the markers show it, and
  // nothing is drawn over them
  const fitted =
    layer === 'planned' || (editing && survey?.state === 'committed')
      ? {}
      : found;
  const markers = planMarkers(drawn, anchors, found);
  const origin =
    !editing || sketch.origin === undefined
      ? undefined
      : markers[sketch.origin];
  const xAxis = sketch.xAxis === undefined ? undefined : markers[sketch.xAxis];
  const bounds =
    drag?.bounds ??
    canvasBounds(
      [
        ...(editing ? Object.values(markers).map(({ point }) => point) : []),
        ...Object.values(fitted),
        ...(layer === 'measured' || swapFound ? [] : Object.values(planned)),
      ],
      size.width,
      size.height
    );
  if (bounds === undefined) {
    return null;
  }

  const width = bounds.maxEast - bounds.minEast;
  const height = bounds.maxNorth - bounds.minNorth;
  const unit = Math.max(width, height);
  // A metre-based font all but disappeared when the workbench got short.
  // Size the labels in screen pixels and reserve the corners for IDs only.
  const scale = Math.min(size.width / width, size.height / height);
  const fontSize = scale > 0 ? 16 / scale : unit * 0.04;
  const radius = fontSize * 0.43;
  const x = (east: number): number => east - bounds.minEast;
  const y = (north: number): number => bounds.maxNorth - north;
  const step = getGridStep(
    unit,
    Math.max(6, Math.floor(unit / fontSize / 2.5))
  );
  const gridColor = theme.palette.divider;
  const labelColor = theme.palette.text.secondary;
  const axisColor = theme.palette.text.primary;
  const levelOf = (id: string): number => sketch.groupOf[id] ?? 0;
  const axes = planAxes(origin?.point, xAxis?.point, fontSize * 3, bounds);

  const pointAt = (event: React.PointerEvent): NePoint | undefined => {
    const box = svg?.getBoundingClientRect();
    const point =
      box === undefined
        ? undefined
        : scenePointFromClient(
            { x: event.clientX, y: event.clientY },
            box,
            bounds
          );
    return point === undefined
      ? undefined
      : { north: roundCm(point.north), east: roundCm(point.east) };
  };

  const dragHandlers = (id: string) => ({
    onPointerDown(event: React.PointerEvent<SVGGElement>) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ id, point: markers[id].point, moved: false, bounds });
    },
    onPointerMove(event: React.PointerEvent<SVGGElement>) {
      const point = drag?.id === id ? pointAt(event) : undefined;
      if (drag !== undefined && point !== undefined) {
        setDrag({ ...drag, point, moved: true });
      }
    },
    onPointerUp() {
      // a press without a move places nothing
      if (drag?.id === id && drag.moved) {
        onMove(id, drag.point);
      }
      setDrag(undefined);
    },
    onPointerCancel() {
      setDrag(undefined);
    },
  });

  const blocked = new Set(
    (survey?.gate.blocked ?? []).flatMap(({ device, peer }) => [device, peer])
  );
  const fitColor = (id: string) =>
    blocked.has(id) ? theme.palette.error.main : theme.palette.success.main;
  const initiator =
    survey?.state === 'measuring' ? survey.initiator : undefined;

  /** A label in the corner its tier owns. */
  const label = (
    cx: number,
    cy: number,
    tier: number,
    color: string,
    text: string
  ) => {
    const { anchor, dx, dy } = TIER_LABELS[tier];
    const baseline = cy + dy * radius;
    return (
      <text
        x={cx + dx * radius}
        y={Math.min(height - fontSize * 0.2, Math.max(fontSize, baseline))}
        textAnchor={anchor}
        fontSize={fontSize}
        fontWeight={700}
        paintOrder='stroke'
        stroke={theme.palette.background.paper}
        strokeWidth={fontSize * 0.23}
        fill={color}
        style={{ userSelect: 'none', pointerEvents: 'none' }}
      >
        {text}
      </text>
    );
  };

  /** An arrow from the origin to `tip`, named at its head. */
  const arrow = (tip: NePoint, name: string, testId: string) => {
    // non-null: an arrow is drawn only with the axes
    const from = axes!.origin;
    const dx = x(tip.east) - x(from.east);
    const dy = y(tip.north) - y(from.north);
    const length = Math.hypot(dx, dy);
    if (length < radius) {
      // no room for it in the view
      return null;
    }
    const ux = dx / length;
    const uy = dy / length;
    const head = radius * 1.6;
    const tipX = x(tip.east);
    const tipY = y(tip.north);
    return (
      <g data-testid={testId}>
        <line
          x1={x(from.east)}
          y1={y(from.north)}
          x2={tipX - ux * head}
          y2={tipY - uy * head}
          stroke={axisColor}
          strokeWidth={fontSize * 0.12}
        />
        <polygon
          points={`${tipX},${tipY} ${tipX - ux * head - uy * head * 0.5},${
            tipY - uy * head + ux * head * 0.5
          } ${tipX - ux * head + uy * head * 0.5},${
            tipY - uy * head - ux * head * 0.5
          }`}
          fill={axisColor}
        />
        <text
          x={tipX + ux * radius * 2}
          y={tipY + uy * radius * 1.3 + fontSize * 0.35}
          textAnchor='middle'
          fontSize={fontSize}
          fontWeight='bold'
          fill={axisColor}
        >
          {name}
        </text>
      </g>
    );
  };

  return (
    <svg
      ref={setSvg}
      data-layer={layer}
      aria-label={t('rtlsSurvey.plan.map')}
      data-testid='rtls-survey-plan'
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio='xMidYMid meet'
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      {getGridLines(bounds.minEast, bounds.maxEast - fontSize * 1.6, step).map(
        (east) => (
          <g key={`e${east}`}>
            <line
              x1={x(east)}
              y1={0}
              x2={x(east)}
              y2={height}
              stroke={gridColor}
              strokeWidth={fontSize / 16}
            />
            <text
              x={x(east) + fontSize * 0.2}
              y={height - fontSize * 0.3}
              fontSize={fontSize * 0.8}
              fill={labelColor}
            >
              {east}
            </text>
          </g>
        )
      )}
      {getGridLines(
        bounds.minNorth + fontSize,
        bounds.maxNorth - fontSize,
        step
      ).map((north) => (
        <g key={`n${north}`}>
          <line
            x1={0}
            y1={y(north)}
            x2={width}
            y2={y(north)}
            stroke={gridColor}
            strokeWidth={fontSize / 16}
          />
          <text
            x={fontSize * 0.3}
            y={y(north) - fontSize * 0.2}
            fontSize={fontSize * 0.8}
            fill={labelColor}
          >
            {north}
          </text>
        </g>
      ))}

      {/* the declared frame: X through the +x anchor, Y at a right angle */}
      {axes !== undefined && (
        <g data-testid='rtls-survey-axis'>
          {arrow(axes.xTip, t('rtlsSurvey.plan.x'), 'rtls-survey-axis-x')}
          {arrow(axes.yTip, t('rtlsSurvey.plan.y'), 'rtls-survey-axis-y')}
          <text
            x={x(axes.origin.east) - radius * 1.6}
            y={y(axes.origin.north) + radius * 3.4}
            textAnchor='end'
            fontSize={fontSize * 0.8}
            fill={axisColor}
          >
            {t('rtlsSurvey.plan.origin')}
          </text>
        </g>
      )}

      {/* the fit over the sketch: where each anchor was found. With two
       * anchors that look swapped the frame of the fit hangs on the wrong
       * ones, so how far each stands from its sketched place says nothing */}
      {Object.entries(fitted).map(([id, point]) => {
        const marker = editing ? markers[id] : undefined;
        const tier = tierOf(levelOf(id));
        const color = fitColor(id);
        const moved = fit?.anchors[id]?.movedM;
        const cx = x(point.east);
        const cy = y(point.north);
        return (
          <g
            key={`fit${id}`}
            data-testid={`rtls-survey-fitted-${id}`}
            data-tier={tier}
          >
            {moved !== undefined && (
              <title>
                {t('rtlsSurvey.plan.moved', {
                  anchor: nameOf(id),
                  cm: centimetres(moved),
                })}
              </title>
            )}
            {marker !== undefined && !swapFound && (
              <line
                data-testid={`rtls-survey-fitted-line-${id}`}
                x1={x(marker.point.east)}
                y1={y(marker.point.north)}
                x2={cx}
                y2={cy}
                stroke={color}
                strokeWidth={fontSize * 0.12}
              />
            )}
            <polygon
              points={diamond(cx, cy, radius * tierRadius(tier) * 0.9)}
              fill={tier === 0 ? color : 'none'}
              stroke={color}
              strokeWidth={radius * 0.35}
            />
          </g>
        );
      })}

      {editing && (
        <SurveyProfileOverlay
          page={profile}
          planned={planned}
          found={found}
          pointOf={(id) => found[id] ?? markers[id]?.point}
          tierOf={(id) => tierOf(levelOf(id))}
          x={x}
          y={y}
          radius={radius}
          unit={Math.min(unit, fontSize * 36)}
        />
      )}
      {layer === 'planned' &&
        Object.entries(planned).map(([id, point]) => {
          const tier = tierOf(levelOf(id));
          const cx = x(point.east);
          const cy = y(point.north);
          const color = groupColor(levelOf(id));
          return (
            <g key={id} data-testid={`rtls-survey-target-${id}`}>
              <circle
                cx={cx}
                cy={cy}
                r={radius * tierRadius(tier)}
                fill={tier === 0 ? color : 'none'}
                stroke={color}
                strokeWidth={radius * 0.3}
              />
              {label(cx, cy, tier, axisColor, nameOf(id))}
            </g>
          );
        })}

      {/* the sketch: one marker per online anchor, dragged to place it. The
       * lowest tier is drawn last, so that a dot under a ring can be taken */}
      {editing &&
        [...anchors]
          .sort((a, b) => levelOf(b.id) - levelOf(a.id))
          .map(({ id }) => {
            const { known, point } = markers[id];
            const out = sketch.excluded.includes(id);
            const tier = tierOf(levelOf(id));
            const color = out
              ? theme.palette.text.disabled
              : groupColor(levelOf(id));
            const cx = x(point.east);
            const cy = y(point.north);
            const size = radius * tierRadius(tier);
            // with the fit drawn, the fit names the anchor and the sketch
            // marker steps back
            const ghost = id in fitted;
            return (
              <g
                key={id}
                data-testid={`rtls-survey-anchor-${id}`}
                data-known={known}
                data-tier={tier}
                style={{
                  cursor: drag?.id === id ? 'grabbing' : 'grab',
                  touchAction: 'none',
                }}
                {...dragHandlers(id)}
              >
                {id === initiator && (
                  <circle
                    data-testid='rtls-survey-initiator'
                    cx={cx}
                    cy={cy}
                    r={radius * 4.2}
                    fill='none'
                    stroke={theme.palette.warning.main}
                    strokeWidth={fontSize * 0.22}
                    style={{ pointerEvents: 'none' }}
                  />
                )}
                {tier > 0 && (
                  // a ring is thin to hit: this one, unseen, is taken with it
                  <circle
                    cx={cx}
                    cy={cy}
                    r={size}
                    fill='none'
                    stroke='transparent'
                    strokeWidth={radius * 1.2}
                    pointerEvents='stroke'
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={size}
                  fill={tier === 0 && known ? color : 'none'}
                  opacity={ghost ? 0.4 : 1}
                  stroke={color}
                  strokeWidth={radius * (tier === 0 ? 0.3 : 0.5)}
                  strokeDasharray={known ? undefined : `${radius * 0.6}`}
                  pointerEvents={tier === 0 ? 'all' : 'stroke'}
                />
                {!ghost && label(cx, cy, tier, labelColor, nameOf(id))}
              </g>
            );
          })}
      {/* Draw IDs last so offset lines never cross the text. */}
      {Object.entries(fitted).map(([id, point]) => (
        <g key={id} style={{ pointerEvents: 'none' }}>
          {label(
            x(point.east),
            y(point.north),
            tierOf(levelOf(id)),
            fitColor(id),
            nameOf(id)
          )}
        </g>
      ))}
    </svg>
  );
};

export default SurveyPlan;
