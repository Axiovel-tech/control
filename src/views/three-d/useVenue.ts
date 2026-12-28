import { createSelector } from '@reduxjs/toolkit';
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { getThreeDViewSettings } from '~/features/settings/selectors';
import type { World } from '~/features/three-d/world';
import { readHallFile } from '~/features/venue-plan/hall-storage';
import {
  getStage,
  getVenue,
  getVenuePlan,
} from '~/features/venue-plan/selectors';
import type { Venue } from '~/features/venue-plan/types';
import type { RootState } from '~/store/reducers';

import { boundsOf } from './engine/bounds';
import type { ShownVenue } from './engine/hall-layer';
import type { Viewer } from './engine/viewer';

/** Height of a hall that is raised from a plan, which tells none, metres. */
const RAISED_HEIGHT = 10;

const modelOf = (
  venue: Venue,
  wantsFull: boolean
): NonNullable<ShownVenue['model']> => {
  const { exposure, model, textures } = venue.hall;
  const wanted = wantsFull ? 'full' : 'half';
  const size = textures.includes(wanted) ? wanted : textures[0];
  return {
    exposure,
    files: {
      model: async () => readHallFile(venue, model),
      picture: async (path) => readHallFile(venue, `${size}/${path}`),
    },
  };
};

/** Shared by all views, since the viewer loads a hall again if this changes. */
const getShownVenue = createSelector(
  getVenuePlan,
  getVenue,
  (state: RootState) => getThreeDViewSettings(state).detail === 'high',
  (plan, venue, wantsFull): ShownVenue | undefined => {
    if (plan === undefined) {
      return undefined;
    }

    const flightCeiling = Math.max(
      0,
      ...(venue?.stages ?? []).map(({ limits }) => limits.ceiling)
    );
    return {
      shape: {
        walls: plan.walls,
        pillars: plan.pillars,
        height: Math.max(RAISED_HEIGHT, Math.ceil(flightCeiling)),
      },
      flightCeiling,
      model: venue && modelOf(venue, wantsFull),
    };
  }
);

/**
 * Puts the drones into the venue when their place in it is known.
 *
 * @returns whether the 3D hall could not be loaded
 */
export const useVenue = (viewer: Viewer | undefined, { onPlan }: World) => {
  const venue = useSelector(getShownVenue);
  const limits = useSelector(getStage)?.limits;
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setHasFailed(false);
    viewer?.setVenue(onPlan ? venue : undefined).catch((error: unknown) => {
      console.error('Cannot show the 3D hall', error);
      if (current) {
        setHasFailed(true);
      }
    });
    return () => {
      current = false;
    };
  }, [viewer, venue, onPlan]);

  useEffect(() => {
    const walls = limits?.region.flat() ?? [];
    viewer?.setFlightArea(
      onPlan && limits !== undefined && walls.length > 0
        ? boundsOf({ walls, height: limits.ceiling })
        : undefined
    );
  }, [viewer, limits, onPlan]);

  return hasFailed;
};
