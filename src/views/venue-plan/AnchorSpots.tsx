import type { PlanPoint } from '~/features/venue-plan/types';

export type AnchorAt = { slot: number; at: PlanPoint };

type Props = {
  anchors: AnchorAt[];
  /** A length on the drawing that looks the same at every zoom. */
  unit: number;
  isMatched: boolean;
  isNamed: boolean;
};

const COLOR = '#2267d4';

/** Anchors by their names, with one mark for those that share a spot. */
const AnchorSpots = ({ anchors, unit, isMatched, isNamed }: Props) => {
  const spots: Array<{ at: PlanPoint; slots: number[] }> = [];
  for (const { slot, at } of anchors) {
    const spot = spots.find(
      (other) =>
        Math.hypot(other.at[0] - at[0], other.at[1] - at[1]) < 24 * unit
    );
    if (spot) {
      spot.slots.push(slot);
    } else {
      spots.push({ at, slots: [slot] });
    }
  }

  return spots.map(({ at: [cx, cy], slots }) => (
    <g key={slots[0]}>
      <circle
        cx={cx}
        cy={cy}
        r={7 * unit}
        fill={isMatched ? COLOR : 'none'}
        stroke={isMatched ? 'white' : COLOR}
        strokeWidth={1.6 * unit}
      />
      {isNamed && (
        <text
          x={cx}
          y={cy + 22 * unit}
          fontSize={13 * unit}
          fontWeight={700}
          textAnchor='middle'
          fill={COLOR}
        >
          {slots.map((slot) => `A${slot}`).join(' · ')}
        </text>
      )}
    </g>
  ));
};

export default AnchorSpots;
