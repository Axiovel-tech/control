import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import {
  forwardRef,
  type PointerEvent,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { createSelectionHandlerThunk } from '~/components/helpers/lists';
import { isVenueSetupOpen } from '~/features/session/selectors';
import { setFeatureIdForTooltip } from '~/features/session/slice';
import { getThreeDViewSettings } from '~/features/settings/selectors';
import { getRoomCorners, isRoomVisible } from '~/features/show/selectors';
import { getWorld } from '~/features/three-d/world';
import { setSelectedUAVIds } from '~/features/uavs/actions';
import { getSelectedUAVIds } from '~/features/uavs/selectors';
import { uavIdToGlobalId } from '~/model/identifiers';
import { useAppDispatch } from '~/store/hooks';

import { roomBetween } from './engine/bounds';
import { acquireViewer, releaseViewer } from './engine/shared-viewer';
import type { Viewer } from './engine/viewer';
import { useDrones } from './useDrones';
import { useOverlayContent } from './useOverlayContent';
import { useShow } from './useShow';
import { useVenue } from './useVenue';

/** Movement of the pointer that makes a click a drag, CSS pixels. */
const DRAG_THRESHOLD = 4;

const GRID_STEPS = { none: 0, '1m': 1, '5m': 5 };

const selectDrone = createSelectionHandlerThunk({
  getSelection: getSelectedUAVIds,
  setSelection: setSelectedUAVIds,
})!; // null only when it is given nothing to do

export type ThreeDViewHandle = {
  fit: () => void;
};

const ThreeDView = forwardRef<ThreeDViewHandle>((_props, ref) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { detail, grid, lighting, showStatistics } = useSelector(
    getThreeDViewSettings
  );
  const roomVisible = useSelector(isRoomVisible);
  const roomCorners = useSelector(getRoomCorners);
  const world = useSelector(getWorld);
  const overlays = useOverlayContent(world);

  const containerRef = useRef<HTMLDivElement>(null);
  const statisticsRef = useRef<HTMLDivElement>(null);
  const pressedAt = useRef<[number, number]>([0, 0]);
  const [viewer, setViewer] = useState<Viewer>();
  const [isWindowVisible, setIsWindowVisible] = useState(true);
  const isCovered = useSelector(isVenueSetupOpen);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }

    const acquired = acquireViewer(detail);
    acquired.attach(container);
    setViewer(acquired);
    return () => {
      setViewer(undefined);
      releaseViewer();
      dispatch(setFeatureIdForTooltip(undefined));
    };
  }, [detail, dispatch]);

  useEffect(
    () => window.bridge?.onWindowVisibilityChanged(setIsWindowVisible),
    []
  );

  // The venue setup covers the view, and drawing would slow its import down
  useEffect(() => {
    viewer?.setSeen(isWindowVisible && !isCovered);
  }, [viewer, isWindowVisible, isCovered]);

  useImperativeHandle(ref, () => ({ fit: () => viewer?.fit() }), [viewer]);

  useEffect(() => {
    viewer?.setLighting(lighting);
  }, [viewer, lighting]);

  useEffect(() => {
    viewer?.setGrid(GRID_STEPS[grid]);
  }, [viewer, grid]);

  useEffect(() => {
    viewer?.setRoom(roomVisible ? roomBetween(...roomCorners) : undefined);
  }, [viewer, roomVisible, roomCorners]);

  useEffect(() => {
    viewer?.setOverlays(overlays);
  }, [viewer, overlays]);

  const hasHallFailed = useVenue(viewer, world);
  const { planned, hasFailed: hasShowFailed } = useShow(viewer, world);
  useDrones(viewer, world, planned);

  useEffect(() => {
    if (viewer === undefined || !showStatistics) {
      return;
    }

    viewer.onFrame = ({ frameTime, drawCalls, triangles, detail }) => {
      if (statisticsRef.current) {
        statisticsRef.current.textContent = `${frameTime.toFixed(1)} ms · ${drawCalls} · ${triangles} · ${detail}`;
      }
    };

    return () => {
      viewer.onFrame = undefined;
    };
  }, [viewer, showStatistics]);

  const pickAt = (event: PointerEvent) => {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    return viewer?.pick(event.clientX - left, event.clientY - top);
  };

  const onPointerMove = (event: PointerEvent) => {
    const id = event.buttons === 0 ? pickAt(event) : undefined;
    event.currentTarget.classList.toggle('over-drone', id !== undefined);
    dispatch(setFeatureIdForTooltip(id && uavIdToGlobalId(id)));
  };

  const onPointerUp = (event: PointerEvent) => {
    const [x, y] = pressedAt.current;
    const id = pickAt(event);
    if (
      event.button === 0 &&
      id !== undefined &&
      Math.hypot(event.clientX - x, event.clientY - y) < DRAG_THRESHOLD
    ) {
      dispatch(selectDrone(id, event));
    }
  };

  return (
    <Box
      ref={containerRef}
      data-testid='three-d-view'
      sx={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        '& canvas': { display: 'block' },
        '&.over-drone': { cursor: 'pointer' },
      }}
      onPointerDown={(event) => {
        pressedAt.current = [event.clientX, event.clientY];
      }}
      onPointerLeave={() => dispatch(setFeatureIdForTooltip(undefined))}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {(hasHallFailed || hasShowFailed) && (
        <Alert
          severity='error'
          sx={{ position: 'absolute', left: 8, right: 8, bottom: 8 }}
        >
          {t(hasHallFailed ? 'threeDView.hallFailed' : 'threeDView.showFailed')}
        </Alert>
      )}
      {showStatistics && (
        <Box
          ref={statisticsRef}
          sx={{
            position: 'absolute',
            left: 8,
            bottom: 8,
            font: '12px monospace',
            color: '#b9c6d1',
            pointerEvents: 'none',
          }}
        />
      )}
    </Box>
  );
});

ThreeDView.displayName = 'ThreeDView';

export default ThreeDView;
