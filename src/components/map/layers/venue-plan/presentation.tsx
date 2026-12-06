import createColor from 'color';
import Collection from 'ol/Collection';
import type OLFeature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import { Circle, Fill, Stroke, Style, Text } from 'ol/style';
import { useEffect, useMemo } from 'react';

import { layer as olLayer, source } from '@collmot/ol-react';

import {
  type FlatEarthCoordinateSystem,
  mapViewCoordinateFromLonLat,
} from '~/utils/geography';

import {
  createVenuePlanFeatures,
  type VenuePlanFeatureKind,
  type VenuePlanLayerContent,
} from './features';

type VenuePlanLayerProps = VenuePlanLayerContent & {
  /** The cell frame on the map; see `getCellFrameOnMap`. */
  cellFrame: FlatEarthCoordinateSystem;

  /** Text colour of the current theme; the drawing is in tints of it */
  ink: string;

  /** Accent colour of the current theme, for the entrance and the markers */
  accent: string;

  labelFont?: string;

  zIndex?: number;
};

const createStyleFunction = (
  ink: string,
  accent: string,
  labelFont: string
) => {
  const tint = (alpha: number) => createColor(ink).alpha(alpha).string();
  const marker = (radius: number, fill: boolean) =>
    new Style({
      image: new Circle({
        radius,
        stroke: new Stroke({ color: accent, width: 2 }),
        fill: fill ? new Fill({ color: accent }) : undefined,
      }),
    });
  const styles: Record<Exclude<VenuePlanFeatureKind, 'pillar'>, Style> = {
    wall: new Style({ stroke: new Stroke({ color: tint(0.7), width: 2 }) }),
    entrance: new Style({ stroke: new Stroke({ color: accent, width: 5 }) }),
    opening: new Style({ stroke: new Stroke({ color: tint(0.3), width: 4 }) }),
    line: new Style({
      stroke: new Stroke({ color: tint(0.35), width: 1, lineDash: [6, 4] }),
    }),
    reference: marker(4, true),
    located: marker(7, false),
  };
  const pillarStroke = new Stroke({ color: tint(0.7), width: 1.5 });
  const pillarFill = new Fill({ color: tint(0.12) });
  const labelFill = new Fill({ color: tint(0.75) });
  const pillarStyles = new Map<string, Style>();
  const pillarStyleFor = (text: string): Style => {
    let style = pillarStyles.get(text);
    if (!style) {
      style = new Style({
        stroke: pillarStroke,
        fill: pillarFill,
        text: new Text({
          fill: labelFill,
          font: `600 11px ${labelFont}`,
          // above the centre, clear of the located and reference markers there
          offsetY: -18,
          text,
        }),
      });
      pillarStyles.set(text, style);
    }

    return style;
  };

  return (feature: FeatureLike): Style | undefined => {
    const kind: VenuePlanFeatureKind = feature.get('kind');
    if (kind === 'pillar') {
      const text: string = feature.get('text') ?? '';
      return pillarStyleFor(text);
    }

    return styles[kind];
  };
};

/**
 * The venue plan laid over the anchor cell: the walls, the openings with the
 * entrance in the accent colour, the pillars with their ids, the other lines
 * dashed, and small markers where the operator's reference points and the
 * last located spot lie in the cell.
 */
export const VenuePlanLayer = ({
  plan,
  registration,
  references,
  located,
  cellFrame,
  ink,
  accent,
  labelFont = 'sans-serif',
  zIndex,
}: VenuePlanLayerProps) => {
  const features = useMemo(() => new Collection<OLFeature>(), []);
  useEffect(() => {
    features.clear();
    features.extend(
      createVenuePlanFeatures(
        { plan, registration, references, located },
        ({ north, east }) =>
          mapViewCoordinateFromLonLat(cellFrame.toLonLat([north, east]))
      )
    );
  }, [features, plan, registration, references, located, cellFrame]);
  const style = useMemo(
    () => createStyleFunction(ink, accent, labelFont),
    [ink, accent, labelFont]
  );

  return (
    <olLayer.Vector
      updateWhileAnimating
      updateWhileInteracting
      style={style}
      zIndex={zIndex}
    >
      <source.Vector features={features} />
    </olLayer.Vector>
  );
};
