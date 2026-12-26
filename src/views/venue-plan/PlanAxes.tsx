import type { PlanPoint } from '~/features/venue-plan/types';

const LENGTH = 34;

/** The zero of the drawing and the way X and Y grow, to measure from. */
const PlanAxes = ({
  draw,
  unit,
  color,
}: {
  draw: (point: PlanPoint) => PlanPoint;
  /** A length on the drawing that looks the same at every zoom. */
  unit: number;
  color: string;
}) => {
  const [zx, zy] = draw([0, 0]);
  const axes = [
    { name: 'X', tip: draw([1, 0]), side: 1 },
    { name: 'Y', tip: draw([0, 1]), side: -1 },
  ];
  return (
    <g fill={color} stroke={color} strokeWidth={2 * unit}>
      {axes.map(({ name, tip, side }) => {
        const [dx, dy] = [tip[0] - zx, tip[1] - zy];
        const at = (along: number, across: number) =>
          [
            zx + (dx * along - dy * across) * unit,
            zy + (dy * along + dx * across) * unit,
          ].join(' ');
        return (
          <g key={name}>
            <path d={`M${at(0, 0)}L${at(LENGTH, 0)}`} />
            <path
              d={`M${at(LENGTH + 7, 0)}L${at(LENGTH, 4)}L${at(LENGTH, -4)}Z`}
              stroke='none'
            />
            <text
              transform={`translate(${at(LENGTH, 13 * side)})`}
              fontSize={12 * unit}
              fontWeight={700}
              stroke='none'
              textAnchor='middle'
              dominantBaseline='central'
            >
              {name}
            </text>
          </g>
        );
      })}
      <circle cx={zx} cy={zy} r={3 * unit} stroke='none' />
    </g>
  );
};

export default PlanAxes;
