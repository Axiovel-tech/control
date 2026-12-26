import {
  Box3,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Plane,
  Vector3,
} from 'three';

import type { HallBounds } from './bounds';
import type { DroneLight, SurfaceUniforms } from './drone-light';
import type { Hall, Lighting } from './hall';
import type { HallModel } from './hall-model';

/** Share of the light of the hall that is left during a show. */
const NIGHT = { baked: 0.035, lamps: 0.12, exposure: 2 };

/** Brightest a lamp is drawn, whatever its model says. */
const BRIGHTEST_LAMP = 24;

/** A surface that ends below this height is a floor, metres. */
const HIGHEST_FLOOR = 0.05;

/** Real floors and walls are far lighter than those of the empty hall. */
const POOL = 1.1;
const POLISH = 0.55;
const AMBIENT = { dark: 0.06, light: 0.2 };

/** How far inside its wall an open side is cut, metres. */
const CUT = 0.3;

/**
 * What is left outside the walls when the hall is seen from above, metres:
 * doors and windows in the wall, but no rooms behind them.
 */
const WALL = 1;

/** Distance of a cut that cuts nothing, metres. */
const BEYOND = 1000;

/**
 * Height over the flight ceiling where the roof is cut, metres. Small, because a
 * low ceiling may be right above.
 */
const OVER_FLIGHT = 0.05;

type Surface = {
  material: MeshStandardMaterial;
  baked: number;
  lamp: number;
  floor: boolean;
  uniforms: SurfaceUniforms;
};

/** A hall made from a model, with its own light baked in. */
export class VenueHall implements Hall {
  readonly object = new Group();
  readonly exposure: Record<Lighting, number>;
  private readonly surfaces: Surface[] = [];
  /** Sides towards min x, max x, min z, max z and the roof, in the scene. */
  private readonly cuts = [
    new Plane(new Vector3(1, 0, 0)),
    new Plane(new Vector3(-1, 0, 0)),
    new Plane(new Vector3(0, 0, 1)),
    new Plane(new Vector3(0, 0, -1)),
    new Plane(new Vector3(0, -1, 0)),
  ];

  /** For the few things that have no baked light, such as rails. */
  private readonly ambient = new HemisphereLight(0xfff0de);

  constructor(
    private readonly model: HallModel,
    light: DroneLight,
    exposure: number,
    private readonly inside: HallBounds
  ) {
    this.exposure = { light: exposure, dark: exposure * NIGHT.exposure };
    model.scene.updateMatrixWorld(true);

    const seen = new Set<MeshStandardMaterial>();
    model.scene.traverse((object) => {
      if (!(object instanceof Mesh)) {
        return;
      }

      const material: unknown = object.material;
      if (!(material instanceof MeshStandardMaterial) || seen.has(material)) {
        return;
      }

      const uniforms = light.illuminate(material);
      uniforms.uPool.value = POOL;
      seen.add(material);
      material.clippingPlanes = this.cuts;
      material.emissiveIntensity = Math.min(
        material.emissiveIntensity,
        BRIGHTEST_LAMP
      );
      this.surfaces.push({
        material,
        baked: material.lightMapIntensity,
        lamp: material.emissiveIntensity,
        floor: new Box3().setFromObject(object).max.y < HIGHEST_FLOOR,
        uniforms,
      });
    });

    this.object.add(model.scene, this.ambient);
    this.setLighting('dark');
  }

  setLighting(lighting: Lighting) {
    const night = lighting === 'dark';
    this.ambient.intensity = AMBIENT[lighting];
    for (const { material, baked, lamp } of this.surfaces) {
      material.lightMapIntensity = baked * (night ? NIGHT.baked : 1);
      material.emissiveIntensity = lamp * (night ? NIGHT.lamps : 1);
    }
  }

  setReflections(on: boolean) {
    for (const { floor, uniforms } of this.surfaces) {
      uniforms.uPolish.value = on && floor ? POLISH : 0;
    }
  }

  /**
   * Opens the sides that are between the camera and the inside of the hall.
   *
   * @param flightCeiling - height of what flies, which the cut roof stays over
   */
  openTowards(camera: Vector3, flightCeiling: number) {
    const { min, max } = this.inside;
    const [minX, maxX, minZ, maxZ, roof] = this.cuts;
    const lowestRoof = flightCeiling + OVER_FLIGHT;
    const isAbove = camera.y > lowestRoof;
    // a side is cut in front of its wall when the camera is behind that
    const cut = (outside: number) =>
      outside > 0 ? -CUT : isAbove ? WALL : BEYOND;
    minX.constant = cut(min[0] - camera.x) - min[0];
    maxX.constant = cut(camera.x - max[0]) + max[0];
    minZ.constant = cut(-max[1] - camera.z) + max[1];
    maxZ.constant = cut(camera.z + min[1]) - min[1];
    roof.constant = isAbove ? lowestRoof : BEYOND;
  }

  dispose() {
    this.model.dispose();
  }
}
