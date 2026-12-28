/**
 * @file The one viewer of the app, which outlives its panel for a while.
 *
 * Panels come and go whenever a tab is covered or dragged. Building the viewer
 * again each time would be slow, and keeping it would hold graphics memory
 * for something nobody looks at.
 */

import type { ThreeDDetail } from '~/features/settings/types';

import { type CameraPose, Viewer } from './viewer';

/** How long a viewer is kept after its panel went away, ms. */
const GRACE = 30_000;

type Shared = {
  viewer: Viewer;
  detail: ThreeDDetail;
  expiry?: ReturnType<typeof setTimeout>;
};

let shared: Shared | undefined;

/** Where the last viewer looked, for the next one to start from. */
let lastPose: CameraPose | undefined;

const disposeViewer = () => {
  lastPose = shared?.viewer.pose;
  shared?.viewer.dispose();
  shared = undefined;
};

export const acquireViewer = (detail: ThreeDDetail): Viewer => {
  if (shared !== undefined) {
    clearTimeout(shared.expiry);
    if (shared.detail !== detail) {
      disposeViewer();
    }
  }

  if (shared === undefined) {
    shared = { viewer: new Viewer(detail), detail };
    if (lastPose !== undefined) {
      shared.viewer.restorePose(lastPose);
    }
  }

  return shared.viewer;
};

export const releaseViewer = () => {
  if (shared !== undefined) {
    shared.viewer.detach();
    shared.expiry = setTimeout(disposeViewer, GRACE);
  }
};
