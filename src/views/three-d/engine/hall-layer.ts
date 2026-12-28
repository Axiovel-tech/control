import isEqual from 'lodash-es/isEqual';
import {
  Group,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';

import { boundsOf, type HallBounds } from './bounds';
import type { DroneLight } from './drone-light';
import {
  type HallShape,
  type Lighting,
  shapeOfBounds,
  SimpleHall,
} from './hall';
import { type HallFiles, loadHallModel } from './hall-model';
import { VenueHall } from './venue-hall';

/** A hall that is there whatever flies in it. */
export type ShownVenue = {
  /** Outline that stands in until the model is there, or for good. */
  shape: HallShape;
  model?: { files: HallFiles; exposure: number };
  /** Highest point that shows reach, metres. */
  flightCeiling: number;
};

/** The hall around the drones: a venue, or an empty one of the right size. */
export class HallLayer {
  readonly object = new Group();
  private readonly simple: SimpleHall;
  private modelled?: VenueHall;
  private venue?: ShownVenue;
  private failed?: ShownVenue;
  /** Size of the empty hall, while that is what the simple hall is. */
  private emptyBounds?: HallBounds;
  private lighting: Lighting = 'dark';
  private reflections = true;
  /** Settles once no shader is being compiled, which disposing would break. */
  compiling: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly light: DroneLight,
    private readonly renderer: WebGLRenderer
  ) {
    this.simple = new SimpleHall(light);
    this.object.add(this.simple.object);
  }

  /** Size of the venue; undefined for an empty hall, which has any size. */
  get venueBounds(): HallBounds | undefined {
    return this.venue && boundsOf(this.venue.shape);
  }

  /** The venue that is shown or loading; one that failed may be tried again. */
  get shownVenue(): ShownVenue | undefined {
    return this.failed === this.venue ? undefined : this.venue;
  }

  setEmptyHall(bounds: HallBounds) {
    if (isEqual(bounds, this.emptyBounds)) {
      return;
    }

    this.emptyBounds = bounds;
    this.simple.setShape(shapeOfBounds(bounds));
  }

  /**
   * Shows a venue, or the empty hall. Resolves to whether its model came on
   * screen, and rejects when that cannot be loaded; the outline stays then.
   */
  async setVenue(
    venue: ShownVenue | undefined,
    camera: PerspectiveCamera,
    scene: Scene
  ): Promise<boolean> {
    this.venue = venue;
    this.emptyBounds = undefined;
    this.failed = undefined;
    this.closeModel();
    if (venue !== undefined) {
      this.simple.setShape(venue.shape);
    }

    if (venue?.model === undefined) {
      return false;
    }

    const { files, exposure } = venue.model;
    const model = await loadHallModel(files).catch((error: unknown) => {
      if (this.venue === venue) {
        this.failed = venue;
      }

      throw error;
    });
    if (this.venue !== venue) {
      model.dispose();
      return false;
    }

    const hall = new VenueHall(
      model,
      this.light,
      exposure,
      boundsOf(venue.shape)
    );
    this.modelled = hall;
    this.applySettings();
    // compiled ahead, so that the first picture of it does not hold up the app
    this.compiling = this.renderer.compileAsync(hall.object, camera, scene);
    await this.compiling;
    if (this.modelled !== hall) {
      return false;
    }

    this.object.remove(this.simple.object);
    this.object.add(hall.object);
    this.applySettings();
    return true;
  }

  setLighting(lighting: Lighting) {
    this.lighting = lighting;
    this.applySettings();
  }

  /** Sets the grid of halls without a model; it would clash with real floors. */
  setGrid(step: number) {
    this.simple.setGrid(step);
  }

  setReflections(on: boolean) {
    this.reflections = on;
    this.applySettings();
  }

  prepareFrame(camera: PerspectiveCamera) {
    this.modelled?.openTowards(camera.position, this.venue?.flightCeiling ?? 0);
  }

  dispose() {
    this.venue = undefined;
    this.closeModel();
    this.simple.dispose();
  }

  private closeModel() {
    if (this.modelled !== undefined) {
      this.object.remove(this.modelled.object);
      const { modelled } = this;
      void this.compiling.then(() => {
        modelled.dispose();
      });
      this.modelled = undefined;
      this.object.add(this.simple.object);
      this.applySettings();
    }
  }

  private applySettings() {
    for (const hall of [this.simple, this.modelled]) {
      hall?.setLighting(this.lighting);
      hall?.setReflections(this.reflections);
    }

    const shown =
      this.modelled?.object.parent === this.object
        ? this.modelled
        : this.simple;
    this.renderer.toneMappingExposure = shown.exposure[this.lighting];
  }
}
