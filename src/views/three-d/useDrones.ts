import { useEffect, useMemo, useRef } from 'react';
import { shallowEqual, useSelector } from 'react-redux';

import type { World } from '~/features/three-d/world';
import {
  getInactiveUAVIds,
  getSelectedUAVIds,
  getUAVIdsMarkedAsGone,
} from '~/features/uavs/selectors';
import flock from '~/flock';
import { convertRGB565ToHex } from '~/flockwave/parsing';
import { isGPSPositionValid } from '~/model/geography';
import type UAV from '~/model/uav';

import type { DroneReport } from './engine/drones';
import type { ShownShow } from './engine/show-layer';
import type { Viewer } from './engine/viewer';
import { useDroneNotes } from './useDroneNotes';

/** How often silent drones are looked at again, ms. */
const RECHECK = 1000;

/**
 * Shows the drones of the flock in the viewer, and keeps them up to date.
 *
 * @param planned - the show that the drones fly at the moment
 */
export const useDrones = (
  viewer: Viewer | undefined,
  world: World,
  planned: ShownShow | undefined
) => {
  const selected = useSelector(getSelectedUAVIds);
  const inactive = useSelector(getInactiveUAVIds, shallowEqual);
  const gone = useSelector(getUAVIdsMarkedAsGone, shallowEqual);
  const notesOn = useDroneNotes(world, planned);

  const toReport = useMemo(() => {
    const selectedIds = new Set(selected);
    const silentIds = new Set([...inactive, ...gone]);
    return (uav: UAV): DroneReport => {
      const position = isGPSPositionValid(uav.position)
        ? world.fromGPS?.(uav.position)
        : undefined;
      const silent = silentIds.has(uav.id);
      const isSelected = selectedIds.has(uav.id);
      return {
        id: uav.id,
        position,
        color: convertRGB565ToHex(uav.light),
        selected: isSelected,
        ...(position === undefined
          ? { label: '', old: silent, problem: false }
          : notesOn(uav, position, { silent, selected: isSelected })),
      };
    };
  }, [world, selected, inactive, gone, notesOn]);

  // before the reports, whose positions mean something else in another world
  useEffect(() => {
    viewer?.setWorld(world.kind);
  }, [viewer, world.kind]);

  // Reports come several times a second for every drone; they go straight to
  // the viewer and not through React
  const latest = useRef(toReport);
  useEffect(() => {
    latest.current = toReport;
    const reportAll = () => {
      viewer?.report(
        flock
          .getAllUAVIds()
          .flatMap((id) => flock.getUAVById(id) ?? [])
          .map(toReport)
      );
    };

    reportAll();
    const timer = setInterval(reportAll, RECHECK);
    return () => {
      clearInterval(timer);
    };
  }, [viewer, toReport]);

  useEffect(() => {
    if (viewer === undefined) {
      return;
    }

    const report = (uavs: UAV[]) => {
      viewer.report(uavs.map((uav) => latest.current(uav)));
    };

    const added = flock.uavsAdded.add(report);
    const updated = flock.uavsUpdated.add(report);
    const removed = flock.uavsRemoved.add((uavs) => {
      viewer.forget(uavs.map(({ id }) => id));
    });
    return () => {
      flock.uavsAdded.detach(added);
      flock.uavsUpdated.detach(updated);
      flock.uavsRemoved.detach(removed);
      viewer.forgetAll();
    };
  }, [viewer]);
};
