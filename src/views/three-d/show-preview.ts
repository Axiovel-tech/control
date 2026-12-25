/**
 * @file The preview of the loaded show, which keeps its time while the view
 * is closed.
 */

import type { DroneSpecification } from '@skybrush/show-format';
import { Base64 } from 'js-base64';

import type { ShowAudioSource } from '~/features/show-audio/types';
import { type BakedShow, bakeShow } from '~/features/three-d/baked-show';
import { Playback } from '~/features/three-d/playback';

export const playback = new Playback();

let baked: { drones: DroneSpecification[]; show: BakedShow } | undefined;

/** Bakes the show, or takes the one from last time. */
export const getBakedShow = async (
  drones: DroneSpecification[],
  signal: AbortSignal
): Promise<BakedShow> => {
  if (baked?.drones !== drones) {
    const show = await bakeShow(drones, signal);
    signal.throwIfAborted();
    baked = { drones, show };
    playback.load(show.duration);
  }

  return baked.show;
};

/** Gives the playback its music. Returns the function that takes it away. */
export const attachMusic = ({ data, mediaType }: ShowAudioSource) => {
  if (typeof data !== 'string') {
    return undefined;
  }

  const url = URL.createObjectURL(
    new Blob([Uint8Array.from(Base64.toUint8Array(data))], {
      type: mediaType ?? 'audio/mpeg',
    })
  );
  playback.setTrack(new Audio(url));
  return () => {
    playback.setTrack(undefined);
    URL.revokeObjectURL(url);
  };
};
