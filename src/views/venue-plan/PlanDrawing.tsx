import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import FitScreen from '@mui/icons-material/FitScreen';
import { useId, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { pillarOutline } from '~/features/venue-plan/geometry';
import { cellToPlan, planToCell } from '~/features/venue-plan/registration';
import type { VenueMatch } from '~/features/venue-plan/slice';
import type {
  CellPoint,
  PlanPoint,
  Registration,
  VenuePlan,
} from '~/features/venue-plan/types';

import AnchorSpots from './AnchorSpots';
import { toM } from './format';
import PlanAxes from './PlanAxes';

export type MapMark = CellPoint & { label: string; drone?: boolean };
type Point = PlanPoint;
type Props = {
  plan: VenuePlan;
  map?: boolean;
  overlay?: Registration;
  marks?: MapMark[];
  /** Where the anchors stand on the plan, by their layout. */
  places?: Array<{ slot: number; plan: Point }>;
  matches?: VenueMatch[];
  pending?: Point;
  /** Height of what stands above and below it on the screen, pixels. */
  reserved?: number;
  onPick: (point: Point) => void;
};

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const xy = ({ east, north }: CellPoint): Point => [east, -north];
const bounds = (points: Point[]) => {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    size: Math.max(right - left, bottom - top, 1),
  };
};

const PlanDrawing = ({
  plan,
  map = false,
  overlay,
  marks = [],
  places = [],
  matches = [],
  pending,
  reserved = 420,
  onPick,
}: Props) => {
  const { t } = useTranslation();
  const grid = useId().replaceAll(':', '');
  const [camera, setCamera] = useState<ReturnType<typeof bounds>>();
  const [cursor, setCursor] = useState<{
    at: Point;
    point: Point;
    snapped: boolean;
    label?: string;
  }>();
  const drag = useRef<
    | { start: Point; view: ReturnType<typeof bounds>; moved: boolean }
    | undefined
  >(undefined);
  const [nx, ny] = plan.cellNorth;
  const length = Math.hypot(nx, ny);
  const axes: Registration = {
    origin: [0, 0],
    north: [nx / length, ny / length],
  };
  const draw = (p: Point) => xy(planToCell(map && overlay ? overlay : axes, p));
  const paper = bounds(plan.walls.map((p) => xy(planToCell(axes, p))));
  const surveyed = marks.filter((m) => !m.drone).map(xy);
  const area = map
    ? bounds(
        [
          ...surveyed,
          ...matches.map((m) => xy(m.cell)),
          ...(overlay ? plan.walls.map(draw) : []),
        ].concat(surveyed.length || matches.length ? [] : [[0, 0]])
      )
    : paper;
  const view = camera ?? {
    ...area,
    size: Math.max(area.size, paper.size) * 1.24,
  };
  const { x, y, size } = view;
  const u = size / 440;
  const zoom = (factor: number, centre: Point = [x, y]) => {
    const next = Math.max(0.5, Math.min(paper.size * 40, size * factor));
    setCamera({
      x: centre[0] + ((x - centre[0]) * next) / size,
      y: centre[1] + ((y - centre[1]) * next) / size,
      size: next,
    });
  };
  const targets = map
    ? marks.map(xy)
    : [
        ...plan.walls,
        ...plan.pillars.map((p) => p.center),
        ...plan.openings.flatMap(({ from, to }): Point[] => [
          from,
          to,
          [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
        ]),
        ...plan.lines.flatMap((l) => l.points),
        ...places.map((place) => place.plan),
      ].map(draw);
  // Share the caption when a mast's two measured positions almost coincide.
  // Keep the original dots and snap targets so zooming resolves both anchors.
  const captions = new Map<MapMark, string>();
  for (const mark of marks) {
    const near = [...captions.keys()].find(
      (other) =>
        other.drone === mark.drone &&
        Math.abs(other.east - mark.east) < 29 * u &&
        Math.abs(other.north - mark.north) < 15 * u
    );
    if (near) {
      captions.set(near, `${captions.get(near)} · ${mark.label}`);
    } else {
      captions.set(mark, mark.label);
    }
  }
  const locate = (event: PointerEvent<SVGSVGElement>) => {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix.inverse()
    );
    const raw: Point = [p.x, p.y];
    let at = raw,
      nearest = event.altKey ? 0 : 10 / matrix.a;
    for (const target of targets) {
      const d = distance(raw, target);
      if (d < nearest) {
        nearest = d;
        at = target;
      }
    }
    const point: Point = map
      ? [-at[1], at[0]]
      : cellToPlan(axes, { north: -at[1], east: at[0] });
    return {
      point,
      at,
      snapped: at !== raw,
      label: map ? marks[targets.indexOf(at)]?.label : undefined,
    };
  };
  const ink = map ? '#a6c5dc' : '#46627b';
  const shown = map
    ? matches.map((m) => xy(m.cell))
    : matches.map((m) => draw(m.plan));
  const matchedAnchors = matches.flatMap(({ slot }, i) =>
    slot === undefined ? [] : [{ slot, at: shown[i] }]
  );
  const dot = (at: Point, label: string, fill: string) => (
    <g transform={`translate(${at.join(' ')})`}>
      <circle r={12 * u} fill={fill} stroke='white' strokeWidth={1.6 * u} />
      <text
        fontSize={13 * u}
        fontWeight={700}
        fill='white'
        textAnchor='middle'
        dominantBaseline='central'
      >
        {label}
      </text>
    </g>
  );
  const step = 10 ** Math.floor(Math.log10(size / 10));
  const colors = { plan: '#edf3f7', map: '#11273b' };
  const pendingAt =
    pending &&
    (map ? xy({ north: pending[0], east: pending[1] }) : draw(pending));
  return (
    <Box
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 1,
        bgcolor: map ? colors.map : colors.plan,
      }}
    >
      <svg
        data-testid={map ? 'venue-map-drawing' : 'venue-plan-drawing'}
        aria-label={map ? t('venuePlan.map') : t('venuePlan.plan')}
        viewBox={`${x - size / 2} ${y - size / 2} ${size} ${size}`}
        style={{
          display: 'block',
          width: '100%',
          height: `max(220px, 100dvh - ${reserved}px)`,
          cursor: 'crosshair',
          touchAction: 'none',
          userSelect: 'none',
        }}
        onWheel={(e) => {
          const matrix = e.currentTarget.getScreenCTM();
          if (matrix) {
            const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
              matrix.inverse()
            );
            zoom(e.deltaY > 0 ? 1.25 : 0.8, [p.x, p.y]);
          }
        }}
        onPointerDown={(e) => {
          if (e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              start: [e.clientX, e.clientY],
              view,
              moved: false,
            };
          }
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d && (d.moved || distance(d.start, [e.clientX, e.clientY]) > 4)) {
            d.moved = true;
            const scale = e.currentTarget.getScreenCTM()?.a ?? 1;
            setCamera({
              ...d.view,
              x: d.view.x + (d.start[0] - e.clientX) / scale,
              y: d.view.y + (d.start[1] - e.clientY) / scale,
            });
            setCursor(undefined);
          } else setCursor(locate(e));
        }}
        onPointerLeave={() => setCursor(undefined)}
        onPointerCancel={() => {
          drag.current = undefined;
        }}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved) {
            const hit = locate(e);
            if (hit) onPick(hit.point);
          }
          drag.current = undefined;
          setCursor(undefined);
        }}
      >
        {map && (
          <>
            <defs>
              <pattern
                id={grid}
                width={step}
                height={step}
                patternUnits='userSpaceOnUse'
              >
                <path
                  d={`M${step} 0H0V${step}`}
                  stroke='#294258'
                  strokeWidth={u}
                  fill='none'
                />
              </pattern>
            </defs>
            <rect
              x={x - size * 2}
              y={y - size * 2}
              width={size * 4}
              height={size * 4}
              fill={`url(#${grid})`}
            />
            <path
              d={`M${x - size * 2} 0h${size * 4} M0 ${y - size * 2}v${size * 4}`}
              stroke='#597793'
              strokeWidth={u}
            />
          </>
        )}
        {(!map || overlay) && (
          <g stroke={ink} strokeWidth={u * 2}>
            <polygon
              points={plan.walls.map(draw).join(' ')}
              fill={map ? 'none' : 'white'}
            />
            {plan.lines.map(({ points }, i) => (
              <polyline
                key={i}
                points={points.map(draw).join(' ')}
                strokeWidth={u}
                strokeDasharray={`${4 * u} ${5 * u}`}
                fill='none'
                opacity={0.55}
              />
            ))}
            {plan.openings.map(({ kind, from, to }, i) => (
              <polyline
                key={i}
                points={[from, to].map(draw).join(' ')}
                stroke={
                  kind === 'entrance'
                    ? '#19baa5'
                    : kind === 'door'
                      ? '#d89b52'
                      : '#87b6d2'
                }
                strokeWidth={5 * u}
              />
            ))}
            {plan.pillars.map((p) => {
              const [cx, cy] = draw(p.center);
              return (
                <g key={p.id}>
                  <polygon
                    points={pillarOutline(p).map(draw).join(' ')}
                    fill={ink}
                    strokeWidth={u}
                  />
                  {!map && (
                    <text
                      x={cx}
                      y={cy - 17 * u}
                      fill={ink}
                      fontWeight={600}
                      stroke='none'
                      textAnchor='middle'
                      fontSize={13 * u}
                    >
                      {p.id}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
        {!map && <PlanAxes draw={draw} unit={u} color={ink} />}
        {marks.map((m) => {
          const [cx, cy] = xy(m),
            color = m.drone ? '#ffcd72' : '#60e0d1';
          return (
            <g key={JSON.stringify([m.drone, m.label])}>
              <circle
                cx={cx}
                cy={cy}
                r={5 * u}
                stroke={color}
                fill={m.drone ? color : colors.map}
                strokeWidth={2 * u}
              />
              {captions.has(m) && (
                <text
                  x={cx}
                  y={cy - 16 * u}
                  fontSize={13 * u}
                  textAnchor='middle'
                  fill={color}
                >
                  {captions.get(m)}
                </text>
              )}
            </g>
          );
        })}
        {shown.map((at, i) => (
          <g key={i}>
            {map && overlay && (
              <polyline
                points={[at, draw(matches[i].plan)].join(' ')}
                fill='none'
                stroke='#ffb55b'
                strokeWidth={2 * u}
              />
            )}
            {matches[i].slot === undefined &&
              dot(
                at,
                String(i - matchedAnchors.length + 1),
                matches[i].check ? '#aa5c06' : '#2267d4'
              )}
          </g>
        ))}
        {places.length > 0 && matchedAnchors.length === 0 && (
          <AnchorSpots
            isNamed
            anchors={places.map(({ slot, plan: at }) => ({
              slot,
              at: draw(at),
            }))}
            isMatched={false}
            unit={u}
          />
        )}
        <AnchorSpots
          isMatched
          anchors={matchedAnchors}
          isNamed={!map}
          unit={u}
        />
        {pendingAt && dot(pendingAt, '…', '#566c87')}
        {cursor && (
          <circle
            cx={cursor.at[0]}
            cy={cursor.at[1]}
            r={8 * u}
            fill='none'
            stroke={cursor.snapped ? '#15bd92' : '#5299fa'}
            strokeWidth={2 * u}
          />
        )}
      </svg>
      <Box
        sx={{
          position: 'absolute',
          top: 8,
          right: 8,
          display: 'flex',
          bgcolor: 'background.paper',
          borderRadius: 1,
        }}
      >
        <IconButton
          size='small'
          aria-label={t('venuePlan.zoomIn')}
          onClick={() => zoom(0.65)}
        >
          <Add fontSize='small' />
        </IconButton>
        <IconButton
          size='small'
          aria-label={t('venuePlan.zoomOut')}
          onClick={() => zoom(1.5)}
        >
          <Remove fontSize='small' />
        </IconButton>
        <IconButton
          size='small'
          aria-label={t('venuePlan.fitView')}
          onClick={() => setCamera(undefined)}
        >
          <FitScreen fontSize='small' />
        </IconButton>
      </Box>
      <Box
        sx={{
          position: 'absolute',
          bottom: 6,
          left: 8,
          fontSize: 12,
          bgcolor: map ? colors.map : colors.plan,
          color: ink,
          px: 0.6,
          pointerEvents: 'none',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {cursor?.label && (
          <strong style={{ marginRight: 8 }}>{cursor.label}</strong>
        )}
        {cursor
          ? t(map ? 'venuePlan.ne' : 'venuePlan.xy', {
              a: toM(cursor.point[0]),
              b: toM(cursor.point[1]),
            })
          : map
            ? t('venuePlan.grid', { step })
            : t('venuePlan.pan')}
      </Box>
    </Box>
  );
};
export default PlanDrawing;
