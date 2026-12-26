import {
  BackSide,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import type { PlanPoint, VenuePlan } from '~/features/venue-plan/types';

import type { HallBounds } from './bounds';
import type { DroneLight, SurfaceUniforms } from './drone-light';

export type Lighting = 'dark' | 'light';

/** What the viewer needs from a hall, simple or modelled. */
export type Hall = {
  readonly object: Group;
  readonly exposure: Record<Lighting, number>;
  setLighting(lighting: Lighting): void;
  setReflections(on: boolean): void;
  dispose(): void;
};

export type HallShape = {
  walls: PlanPoint[];
  pillars: VenuePlan['pillars'];
  height: number;
};

const LOOK = {
  dark: { ambient: 1.6, grid: 0.05, floor: 0x24282f, walls: 0x4a525e },
  light: { ambient: 2.6, grid: 0.16, floor: 0x4a4e55, walls: 0x8a8d92 },
};

/** Brightness of the walls at the ceiling, as a share of that at the floor. */
const TOP_OF_WALLS = 0.3;

export const shapeOfBounds = ({ min, max, height }: HallBounds): HallShape => ({
  walls: [min, [max[0], min[1]], max, [min[0], max[1]]],
  pillars: [],
  height,
});

const createFloor = (walls: PlanPoint[]) =>
  new ShapeGeometry(
    new Shape(walls.map(([x, y]) => new Vector2(x, y)))
  ).rotateX(-Math.PI / 2);

/** Walls and ceiling that face outwards and get darker towards the top. */
const createShell = (walls: PlanPoint[], height: number) => {
  const outline = walls.map(([x, y]) => new Vector2(x, y));
  if (ShapeUtils.isClockWise(outline)) {
    outline.reverse();
  }

  const positions: number[] = [];
  const shades: number[] = [];
  const add = (x: number, y: number, z: number) => {
    positions.push(x, z, -y);
    const shade = z > 0 ? TOP_OF_WALLS : 1;
    shades.push(shade, shade, shade);
  };

  for (const [index, from] of outline.entries()) {
    const to = outline[(index + 1) % outline.length];
    for (const [{ x, y }, z] of [
      [from, 0],
      [to, 0],
      [to, height],
      [from, 0],
      [to, height],
      [from, height],
    ] as const) {
      add(x, y, z);
    }
  }

  for (const face of ShapeUtils.triangulateShape(outline, [])) {
    for (const corner of face) {
      add(outline[corner].x, outline[corner].y, height);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(shades, 3));
  geometry.computeVertexNormals();
  return geometry;
};

const createPillars = ({ pillars, height }: HallShape) =>
  pillars.length === 0
    ? undefined
    : mergeGeometries(
        pillars.map(({ center, size, shape = 'box' }) => {
          const round = shape === 'round';
          // a cylinder with four sides is a diamond whose corners are on the
          // axes; turned by an eighth it is a box, wider by the root of two
          const radius = shape === 'box' ? Math.SQRT1_2 : 0.5;
          return new CylinderGeometry(
            radius,
            radius,
            height,
            round ? 24 : 4,
            1,
            true,
            shape === 'box' ? Math.PI / 4 : 0
          ).applyMatrix4(
            new Matrix4()
              .makeTranslation(center[0], height / 2, -center[1])
              .scale(new Vector3(size[0], 1, size[1]))
          );
        })
      );

/**
 * A hall without a model: a polished floor, plain walls and pillars.
 *
 * Walls and ceiling show their inner side only, so that they open up for a
 * camera that looks in from outside.
 */
export class SimpleHall implements Hall {
  readonly object = new Group();
  readonly exposure = { dark: 1, light: 1 };
  private readonly ambient = new HemisphereLight(0xdfe8ff, 0x4a4038, 1);
  private readonly floorMaterial = new MeshStandardMaterial({ roughness: 0.5 });
  private readonly wallMaterial = new MeshStandardMaterial({
    roughness: 0.95,
    side: BackSide,
    vertexColors: true,
  });

  private readonly pillarMaterial = new MeshStandardMaterial({
    roughness: 0.95,
  });

  private readonly floorSurface: SurfaceUniforms;
  private meshes: Mesh[] = [];
  private lighting: Lighting = 'dark';
  private gridStep = 1;

  constructor(light: DroneLight) {
    this.floorSurface = light.illuminate(this.floorMaterial);
    light.illuminate(this.wallMaterial);
    light.illuminate(this.pillarMaterial);
    this.applyLook();
  }

  setShape(shape: HallShape) {
    this.clear();
    const shell = new Mesh(
      createShell(shape.walls, shape.height),
      this.wallMaterial
    );
    this.meshes = [
      new Mesh(createFloor(shape.walls), this.floorMaterial),
      shell,
    ];
    const pillars = createPillars(shape);
    if (pillars) {
      this.meshes.push(new Mesh(pillars, this.pillarMaterial));
    }

    this.object.add(this.ambient, ...this.meshes);
  }

  setLighting(lighting: Lighting) {
    this.lighting = lighting;
    this.applyLook();
  }

  /** @param step - distance between grid lines in metres, 0 for no grid */
  setGrid(step: number) {
    this.gridStep = step;
    this.applyLook();
  }

  setReflections(on: boolean) {
    this.floorSurface.uPolish.value = on ? 0.55 : 0;
  }

  dispose() {
    this.clear();
    this.floorMaterial.dispose();
    this.wallMaterial.dispose();
    this.pillarMaterial.dispose();
  }

  private clear() {
    for (const { geometry } of this.meshes) {
      geometry.dispose();
    }

    this.meshes = [];
    this.object.clear();
  }

  private applyLook() {
    const look = LOOK[this.lighting];
    this.ambient.intensity = look.ambient;
    this.floorMaterial.color.setHex(look.floor);
    this.wallMaterial.color.setHex(look.walls);
    this.pillarMaterial.color.setHex(look.walls);
    this.floorSurface.uGridStep.value = this.gridStep || 1;
    this.floorSurface.uGridStrength.value = this.gridStep > 0 ? look.grid : 0;
  }
}
