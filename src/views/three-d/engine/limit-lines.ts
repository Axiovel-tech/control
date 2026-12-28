import type { HeightRange, StageLimits } from '~/features/venue-plan/types';
import type { Coordinate2D, Coordinate3D } from '~/utils/math';

/** Height of lines over the floor, metres, so that it does not hide them. */
const ABOVE_FLOOR = 0.02;

const CIRCLE_STEPS = 32;

const circle = ([x, y]: Coordinate2D, radius: number): Coordinate2D[] =>
  Array.from({ length: CIRCLE_STEPS }, (_, step) => {
    const angle = (step / CIRCLE_STEPS) * 2 * Math.PI;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });

/** Ends of the lines around an upright body, with a line up at each corner. */
const edgesOf = (
  outline: Coordinate2D[],
  bottom: number,
  top: number,
  uprightEvery = 1
): Coordinate3D[] =>
  outline.flatMap(([x, y], index) => {
    const [x1, y1] = outline[(index + 1) % outline.length];
    const edges: Coordinate3D[] = [
      [x, y, bottom],
      [x1, y1, bottom],
      [x, y, top],
      [x1, y1, top],
    ];
    return index % uprightEvery === 0
      ? [...edges, [x, y, bottom], [x, y, top]]
      : edges;
  });

/** Ends of the lines that show where a stage lets drones fly, in pairs. */
export const linesOfLimits = ({
  region,
  ceiling,
  keepOuts,
  zones,
}: StageLimits): Record<'area' | 'keepOuts' | 'zones', Coordinate3D[]> => {
  const heights = ({ from = ABOVE_FLOOR, to = ceiling }: HeightRange) =>
    [from, Math.min(to, ceiling)] as const;
  return {
    area: region.flatMap((outline) => edgesOf(outline, ABOVE_FLOOR, ceiling)),
    keepOuts: keepOuts.flatMap(({ center, radius, ...range }) =>
      edgesOf(circle(center, radius), ...heights(range), CIRCLE_STEPS / 4)
    ),
    zones: zones.flatMap(({ outlines, ...range }) =>
      outlines.flatMap((outline) => edgesOf(outline, ...heights(range)))
    ),
  };
};
