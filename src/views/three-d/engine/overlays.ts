import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
} from 'three';

import Colors from '~/components/colors';
import { worldToScene } from '~/features/three-d/frame';
import type { StageLimits } from '~/features/venue-plan/types';
import type { Coordinate3D } from '~/utils/math';

import type { Label } from './labels';
import { linesOfLimits } from './limit-lines';

export type OverlayContent = {
  takeoff: Coordinate3D[];
  landing: Coordinate3D[];
  paths: Coordinate3D[][];
  axes: boolean;
  limits?: StageLimits;
  anchors: ShownAnchor[];
};

export type ShownAnchor = {
  position: Coordinate3D;
  online: boolean;
  label: string;
};

const LIMIT_COLOR = { area: 0x5f7f94, keepOuts: 0xb0563f, zones: 0x9a8748 };
const ANCHOR_COLOR = { online: 0x35d0a5, offline: 0xff7043 };
const ANCHOR_SIZE = 0.12;

/** Height of flat marks over the floor, metres. */
const ABOVE_FLOOR = 0.015;

const AXIS_LENGTH = 2;

const segments = (points: Coordinate3D[]): Coordinate3D[] =>
  points.slice(1).flatMap((point, index) => [points[index], point]);

const createLines = (points: Coordinate3D[], color: number | string) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(points.flatMap(worldToScene), 3)
  );
  return new LineSegments(geometry, new LineBasicMaterial({ color }));
};

type Lines = LineSegments<BufferGeometry, LineBasicMaterial>;
type Marks = InstancedMesh<BufferGeometry, MeshBasicMaterial>;
type Drawn = Lines | Marks;

/** Triangles on the floor, all in one draw. */
const createMarks = (
  points: Coordinate3D[],
  color: string,
  direction: 1 | -1
) => {
  const tip = 0.2 * direction;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      [tip, 0, 0, -tip / 2, 0, 0.17, -tip / 2, 0, -0.17],
      3
    )
  );
  const marks = new InstancedMesh(
    geometry,
    new MeshBasicMaterial({ color: new Color(color), side: DoubleSide }),
    points.length
  );
  for (const [index, [x, y, z]] of points.entries()) {
    marks.setMatrixAt(
      index,
      new Matrix4().makeTranslation(...worldToScene([x, y, z + ABOVE_FLOOR]))
    );
  }

  return marks;
};

const createAnchors = (anchors: ShownAnchor[]) => {
  const marks = new InstancedMesh(
    new OctahedronGeometry(ANCHOR_SIZE),
    new MeshBasicMaterial(),
    anchors.length
  );
  for (const [index, { position, online }] of anchors.entries()) {
    marks.setMatrixAt(
      index,
      new Matrix4().makeTranslation(...worldToScene(position))
    );
    marks.setColorAt(
      index,
      new Color(online ? ANCHOR_COLOR.online : ANCHOR_COLOR.offline)
    );
  }

  return marks;
};

/** What is drawn over the hall to explain it, rebuilt when it changes. */
export class Overlays {
  readonly object = new Group();
  labels: Label[] = [];
  private drawn: Drawn[] = [];

  set({ takeoff, landing, paths, axes, limits, anchors }: OverlayContent) {
    this.clear();
    if (limits !== undefined) {
      const lines = linesOfLimits(limits);
      for (const kind of ['area', 'zones', 'keepOuts'] as const) {
        if (lines[kind].length > 0) {
          this.show(createLines(lines[kind], LIMIT_COLOR[kind]));
        }
      }
    }

    if (anchors.length > 0) {
      this.show(createAnchors(anchors));
      this.labels = anchors.map(({ label, online, position }) => ({
        text: label,
        position,
        tone: online ? 'plain' : 'problem',
      }));
    }

    if (takeoff.length > 0) {
      this.show(createMarks(takeoff, Colors.markers.takeoff, 1));
    }

    if (landing.length > 0) {
      this.show(createMarks(landing, Colors.markers.landing, -1));
    }

    const lines = paths.flatMap(segments);
    if (lines.length > 0) {
      this.show(createLines(lines, 0x6fe0f5));
    }

    if (axes) {
      const origin: Coordinate3D = [0, 0, ABOVE_FLOOR];
      this.show(
        createLines([origin, [AXIS_LENGTH, 0, ABOVE_FLOOR]], 0xff5252),
        createLines([origin, [0, AXIS_LENGTH, ABOVE_FLOOR]], 0x69d36e),
        createLines([origin, [0, 0, AXIS_LENGTH]], 0x5b9dff)
      );
    }
  }

  private show(...drawn: Drawn[]) {
    this.drawn.push(...drawn);
    this.object.add(...drawn);
  }

  clear() {
    for (const drawn of this.drawn) {
      drawn.geometry.dispose();
      drawn.material.dispose();
      if (drawn instanceof InstancedMesh) {
        drawn.dispose();
      }
    }

    this.drawn = [];
    this.labels = [];
    this.object.clear();
  }
}
