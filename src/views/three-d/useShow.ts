import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';

import { getTickCountOnClockAt } from '~/features/clocks/utils';
import { getClockSkewInMilliseconds } from '~/features/servers/selectors';
import { getShowAudioSource } from '~/features/show-audio/selectors';
import { getDroneSwarmSpecification } from '~/features/show/selectors';
import type { BakedShow } from '~/features/three-d/baked-show';
import {
  getRunningShowClock,
  getThreeDContent,
} from '~/features/three-d/content';
import type { World } from '~/features/three-d/world';

import type { ShownShow } from './engine/show-layer';
import type { Viewer } from './engine/viewer';
import { attachMusic, getBakedShow, playback } from './show-preview';

/** Bakes the loaded show once somebody needs it. */
const useBakedShow = (needed: boolean) => {
  const drones = useSelector(getDroneSwarmSpecification);
  const [show, setShow] = useState<BakedShow>();
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    if (!needed) {
      return;
    }

    const controller = new AbortController();
    getBakedShow(drones, controller.signal).then(setShow, (error: unknown) => {
      if (!controller.signal.aborted) {
        console.error('Cannot show the trajectories of the show', error);
        setHasFailed(true);
      }
    });
    return () => {
      controller.abort();
      setShow(undefined);
      setHasFailed(false);
    };
  }, [drones, needed]);

  return { show, hasFailed };
};

/**
 * Shows the planned drones: all there is to see in a preview, and rings that
 * say where each drone belongs while the show flies.
 *
 * @returns the show that the drones fly at the moment, and whether the loaded
 * one cannot be drawn
 */
export const useShow = (
  viewer: Viewer | undefined,
  { show: placement }: World
): { planned?: ShownShow; hasFailed: boolean } => {
  const isPreview = useSelector(getThreeDContent) === 'show';
  const music = useSelector(getShowAudioSource);
  const clock = useSelector(getRunningShowClock);
  const clockSkew = useSelector(getClockSkewInMilliseconds) ?? 0;
  const { show, hasFailed } = useBakedShow(isPreview || clock !== undefined);

  useEffect(() => {
    if (viewer === undefined || show === undefined || !isPreview) {
      return;
    }

    viewer.setShow({
      show,
      placement,
      style: 'preview',
      getTime: () => playback.advance(),
      isRunning: () => playback.isPlaying,
    });
    const unsubscribe = playback.subscribe(viewer.requestFrame);
    return () => {
      unsubscribe();
      viewer.setShow(undefined);
    };
  }, [viewer, show, placement, isPreview]);

  useEffect(
    () => () => {
      playback.pause();
    },
    [show, isPreview]
  );

  useEffect(
    () =>
      isPreview && show !== undefined && music !== undefined
        ? attachMusic(music)
        : undefined,
    [isPreview, show, music]
  );

  const planned = useMemo(
    (): ShownShow | undefined =>
      show === undefined || clock === undefined || isPreview
        ? undefined
        : {
            show,
            placement,
            style: 'ghosts',
            getTime: () =>
              getTickCountOnClockAt(clock, Date.now() + clockSkew) /
              clock.ticksPerSecond,
            isRunning: () => true,
          },
    [show, placement, clock, clockSkew, isPreview]
  );

  useEffect(() => {
    if (viewer === undefined || planned === undefined) {
      return;
    }

    viewer.setShow(planned);
    // nothing is drawn during the countdown, so somebody has to wake the view
    const wake = setTimeout(
      viewer.requestFrame,
      Math.max(-planned.getTime() * 1000, 0)
    );
    return () => {
      clearTimeout(wake);
      viewer.setShow(undefined);
    };
  }, [viewer, planned]);

  return { planned, hasFailed };
};
