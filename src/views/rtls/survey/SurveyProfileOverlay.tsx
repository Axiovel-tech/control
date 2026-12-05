/**
 * @file What the top view draws of the loaded profile: a dashed ghost where
 * each anchor is planned, a mark on the planned initiators, a line from the
 * planned spot to the fitted one coloured by how far apart they are, and a
 * dashed grey line for each pair the profile skips.
 */

import { useTheme } from '@mui/material/styles';

import { type NePoint } from '~/features/rtls/pos-view-utils';
import { type RtlsSurveyProfilePage } from '~/features/rtls/survey-profile-page';
import { tierRadius } from '~/features/rtls/survey-plan';

import { PLAN_LEVEL_PALETTE } from './labels';

type SurveyProfileOverlayProps = {
  /** The profile loaded into the cell; nothing is drawn without one. */
  page?: RtlsSurveyProfilePage;
  /** Where each anchor is planned, on the plan. */
  planned: Record<string, NePoint>;
  /** Where the fit found each anchor, on the plan. */
  found: Record<string, NePoint>;
  /** Where an anchor is drawn: found, else its marker. */
  pointOf: (id: string) => NePoint | undefined;
  /** The marker tier of an anchor. */
  tierOf: (id: string) => number;
  x: (east: number) => number;
  y: (north: number) => number;
  radius: number;
  unit: number;
};

const SurveyProfileOverlay = ({
  page,
  planned,
  found,
  pointOf,
  tierOf,
  x,
  y,
  radius,
  unit,
}: SurveyProfileOverlayProps) => {
  const theme = useTheme();
  if (page === undefined) {
    return null;
  }
  const ghostColor = theme.palette.text.secondary;
  // a fit in a frame the profile cannot express has no planned spots
  const levels = new Map(
    (page.comparison?.anchors ?? []).flatMap(({ id, level, offset }) =>
      offset === undefined ? [] : [[id, level] as const]
    )
  );

  return (
    <g
      data-testid='rtls-survey-profile-overlay'
      style={{ pointerEvents: 'none' }}
    >
      {page.skipPairs.map(([a, b]) => {
        const from = pointOf(a);
        const to = pointOf(b);
        return from === undefined || to === undefined ? null : (
          <line
            key={`skip${a}-${b}`}
            data-testid={`rtls-survey-skipped-${a}-${b}`}
            x1={x(from.east)}
            y1={y(from.north)}
            x2={x(to.east)}
            y2={y(to.north)}
            stroke={theme.palette.text.disabled}
            strokeWidth={unit * 0.003}
            strokeDasharray={`${radius * 0.8} ${radius * 0.6}`}
          />
        );
      })}
      {Object.entries(planned).map(([id, point]) => {
        const level = levels.get(id);
        const fit = found[id];
        const cx = x(point.east);
        const cy = y(point.north);
        const size = radius * tierRadius(tierOf(id)) * 1.25;
        return (
          <g key={`plan${id}`} data-testid={`rtls-survey-planned-at-${id}`}>
            {level !== undefined && fit !== undefined && (
              <line
                data-testid={`rtls-survey-planned-line-${id}`}
                data-level={level}
                x1={cx}
                y1={cy}
                x2={x(fit.east)}
                y2={y(fit.north)}
                stroke={theme.palette[PLAN_LEVEL_PALETTE[level]].main}
                strokeWidth={unit * 0.004}
              />
            )}
            <circle
              cx={cx}
              cy={cy}
              r={size}
              fill='none'
              stroke={ghostColor}
              strokeWidth={radius * 0.25}
              strokeDasharray={`${radius * 0.5} ${radius * 0.4}`}
            />
            {page.initiators.includes(id) && (
              <polygon
                data-testid={`rtls-survey-planned-initiator-${id}`}
                points={`${cx},${cy - size - radius * 1.6} ${
                  cx - radius * 0.8
                },${cy - size - radius * 0.3} ${cx + radius * 0.8},${
                  cy - size - radius * 0.3
                }`}
                fill={theme.palette.warning.main}
              />
            )}
          </g>
        );
      })}
    </g>
  );
};

export default SurveyProfileOverlay;
