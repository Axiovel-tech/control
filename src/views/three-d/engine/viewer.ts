import isEqual from 'lodash-es/isEqual';
import {
  AgXToneMapping,
  Box3,
  Color,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { BakedShow } from '~/features/three-d/baked-show';
import { worldToScene } from '~/features/three-d/frame';
import type { World } from '~/features/three-d/world';
import type { ThreeDDetail } from '~/features/settings/types';
import type { Coordinate3D } from '~/utils/math';

import { cornersOf, hallAround, type HallBounds, isInside } from './bounds';
import { DETAIL, type DetailLevel, SpeedCheck } from './detail';
import { DroneLight } from './drone-light';
import { DroneLayer, type DroneReport } from './drones';
import { frameBox } from './framing';
import type { Lighting } from './hall';
import { HallLayer, type ShownVenue } from './hall-layer';
import { Labels } from './labels';
import { type OverlayContent, Overlays } from './overlays';
import { RenderLoop } from './render-loop';
import { ShowLayer, type ShownShow } from './show-layer';

export type FrameStatistics = {
  frameTime: number;
  drawCalls: number;
  triangles: number;
  detail: DetailLevel;
};

/** Where the camera is and what it looks at. */
export type CameraPose = {
  position: Vector3;
  target: Vector3;
  /** Show that the pose was chosen for. */
  show?: BakedShow;
  /** Flight area that the pose was chosen for. */
  area?: HallBounds;
  /** What the coordinates of the pose mean. */
  world?: World['kind'];
};

/** Smallest space that is framed, so that one drone does not fill the view. */
const SMALLEST_VIEW = { side: 6, height: 3 };

/**
 * The 3D view without its panel: owns the canvas, so it can move to another
 * panel without losing what is on the graphics card.
 */
export class Viewer {
  onFrame?: (statistics: FrameStatistics) => void;

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(45, 1, 0.1, 1000);
  private readonly controls: OrbitControls;
  private readonly light = new DroneLight();
  private readonly drones = new DroneLayer(this.light);
  private readonly show = new ShowLayer(this.light);
  private readonly hall: HallLayer;
  private readonly overlays = new Overlays();
  private readonly labels = new Labels();
  private readonly loop = new RenderLoop((now) => {
    this.draw(now);
  });

  private readonly resizeObserver = new ResizeObserver(() => {
    this.resize();
  });

  private bounds: HallBounds = hallAround([]);
  /** What the hall has to hold besides the drones. */
  private contents: Coordinate3D[] = [];
  /** Hall whose size is given instead of found. */
  private room?: HallBounds;
  /** Where the drones may fly in the venue. */
  private area?: HallBounds;
  private level: DetailLevel;
  private readonly isDetailAutomatic: boolean;
  private speedCheck?: SpeedCheck;
  /** Largest canvas that the speed was judged on, in pixels. */
  private judgedArea = 0;
  private lastFrame?: number;
  private moving = false;
  private width = 1;
  private height = 1;
  /** Whether the view was framed for something and may stay as it is. */
  private framed = false;
  private framedShow?: BakedShow;
  private world?: World['kind'];
  /** Whether the show is seen in place of the drones. */
  private previewing = false;

  constructor(detail: ThreeDDetail) {
    this.level = detail === 'auto' ? 'medium' : detail;
    this.isDetailAutomatic = detail === 'auto';
    this.renderer = new WebGLRenderer({
      antialias: DETAIL[this.level].antialias,
    });
    this.renderer.toneMapping = AgXToneMapping;
    this.renderer.localClippingEnabled = true;
    this.hall = new HallLayer(this.light, this.renderer);
    this.scene.background = new Color(0x06090e);
    this.scene.add(
      this.hall.object,
      this.overlays.object,
      this.drones.figures.object,
      this.show.figures.object
    );
    this.hall.setEmptyHall(this.bounds);
    this.light.setBounds(this.bounds);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 300;
    this.controls.addEventListener('change', this.requestFrame);
    this.controls.addEventListener('start', this.keepView);
    this.canvas.addEventListener('webglcontextrestored', this.requestFrame);

    this.loop.add((now) => this.advance(now));
    this.applyDetail();
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /** The pose that was framed or chosen, if there was anything to see yet. */
  get pose(): CameraPose | undefined {
    return this.framed
      ? {
          position: this.camera.position.clone(),
          target: this.controls.target.clone(),
          show: this.framedShow,
          area: this.area,
          world: this.world,
        }
      : undefined;
  }

  restorePose({ position, target, show, area, world }: CameraPose) {
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.controls.update();
    this.framed = true;
    this.framedShow = show;
    this.area = area;
    this.world = world;
  }

  attach(container: HTMLElement) {
    container.append(this.canvas, this.labels.element);
    this.resizeObserver.observe(container);
    this.resize();
    this.loop.start();
  }

  /** Stops drawing while nobody can see the view, and goes on after that. */
  setSeen(seen: boolean) {
    if (seen) {
      this.loop.start();
    } else {
      this.loop.stop();
      this.lastFrame = undefined;
    }
  }

  detach() {
    this.loop.stop();
    this.resizeObserver.disconnect();
    this.canvas.remove();
    this.labels.element.remove();
    this.onFrame = undefined;
    this.lastFrame = undefined;
  }

  dispose() {
    this.detach();
    this.controls.dispose();
    this.drones.figures.dispose();
    this.show.figures.dispose();
    this.hall.dispose();
    this.light.dispose();
    this.overlays.clear();
    void this.hall.compiling.then(() => {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    });
  }

  report(reports: DroneReport[]) {
    if (this.drones.report(reports, performance.now()) && !this.previewing) {
      if (this.drones.positions.some((p) => !isInside(this.bounds, p))) {
        this.updateHall();
      }

      this.frameOnce();
      this.requestFrame();
    }
  }

  forget(ids: string[]) {
    if (this.drones.remove(ids)) {
      this.requestFrame();
    }
  }

  forgetAll() {
    this.drones.clear();
    this.requestFrame();
  }

  /** Starts over when coordinates mean something else than before. */
  setWorld(world: World['kind']) {
    if (world !== this.world) {
      this.framed = this.framed && this.world === undefined;
      this.world = world;
      this.forgetAll();
    }
  }

  /** Shows the planned drones, in place of the real ones in a preview. */
  setShow(shown: ShownShow | undefined) {
    this.show.set(shown);
    this.previewing = shown?.style === 'preview';
    this.drones.figures.object.visible = !this.previewing;
    if (this.previewing && shown?.show !== this.framedShow) {
      this.framedShow = shown?.show;
      this.framed = false;
    }

    this.updateHall();
    this.frameOnce();
    this.requestFrame();
  }

  setOverlays(content: OverlayContent) {
    this.overlays.set(content);
    this.contents = [...content.takeoff, ...content.landing];
    this.updateHall();
    this.frameOnce();
    this.requestFrame();
  }

  /** Gives the hall a fixed size, or lets it follow what it holds. */
  setRoom(room: HallBounds | undefined) {
    if (room !== this.room) {
      this.room = room;
      this.updateHall();
      this.requestFrame();
    }
  }

  /** Tells where the drones may fly, and turns the view there. */
  setFlightArea(area: HallBounds | undefined) {
    if (isEqual(area, this.area)) {
      return;
    }

    this.area = area;
    this.framed = false;
    if (area !== undefined && !this.previewing) {
      this.framed = true;
      this.fit();
    }
  }

  readonly requestFrame = () => {
    this.loop.request();
  };

  /**
   * Shows a venue, or the empty hall. Rejects when its model cannot be loaded;
   * its outline stays then.
   */
  async setVenue(venue: ShownVenue | undefined): Promise<void> {
    if (venue !== this.hall.shownVenue) {
      const loading = this.hall.setVenue(venue, this.camera, this.scene);
      this.updateHall();
      this.requestFrame();
      if (await loading) {
        this.judgeAgain();
        this.requestFrame();
      }
    }
  }

  setLighting(lighting: Lighting) {
    this.hall.setLighting(lighting);
    this.requestFrame();
  }

  setGrid(step: number) {
    this.hall.setGrid(step);
    this.requestFrame();
  }

  /** Shows everything there is, or the hall when it is empty. */
  fit() {
    const points = this.occupied.filter((point) =>
      isInside(this.bounds, point)
    );
    if (this.area !== undefined && !this.previewing) {
      points.push(...cornersOf(this.area));
    }

    this.controls.target.copy(frameBox(this.camera, this.boxToFrame(points)));
    this.controls.update();
    this.requestFrame();
  }

  /** The drone at a point of the canvas, in CSS pixels. */
  pick(x: number, y: number): string | undefined {
    return this.previewing
      ? undefined
      : this.drones.pick(x, y, this.camera, this.width, this.height);
  }

  /** Everything that the view and the hall have to hold. */
  private get occupied(): Coordinate3D[] {
    return this.previewing
      ? this.show.corners
      : [...this.contents, ...this.drones.positions];
  }

  private advance(now: number): boolean {
    this.light.clear();
    const flying = !this.previewing && this.drones.advance(now);
    this.moving = this.show.advance() || flying;
    return this.moving;
  }

  private boxToFrame(points: Coordinate3D[]): Box3 {
    const { min, max, height } = this.bounds;
    if (points.length === 0) {
      return new Box3().setFromPoints(
        cornersOf({ min, max, height: height / 2 }).map((point) =>
          new Vector3().fromArray(worldToScene(point))
        )
      );
    }

    const box = new Box3().setFromPoints(
      points.map((point) => new Vector3().fromArray(worldToScene(point)))
    );
    const { x, z } = box.getSize(new Vector3());
    box.expandByVector(
      new Vector3(
        Math.max(SMALLEST_VIEW.side - x, 1) / 2,
        0,
        Math.max(SMALLEST_VIEW.side - z, 1) / 2
      )
    );
    box.min.y = 0;
    box.max.y = Math.max(box.max.y, SMALLEST_VIEW.height);
    return box;
  }

  /** Frames the first thing that appears, and leaves the view alone then. */
  private frameOnce() {
    if (!this.framed && this.occupied.length > 0) {
      this.framed = true;
      this.fit();
    }
  }

  private updateHall() {
    const { venueBounds } = this.hall;
    this.bounds =
      venueBounds ??
      this.room ??
      hallAround([...this.occupied, ...this.show.corners]);
    this.light.setBounds(this.bounds);
    if (venueBounds === undefined) {
      this.hall.setEmptyHall(this.bounds);
    }

    if (!this.framed) {
      this.fit();
    }
  }

  private readonly keepView = () => {
    this.framed = true;
  };

  private applyDetail() {
    const { maxPixelRatio, reflections } = DETAIL[this.level];
    const pixelRatio = Math.min(window.devicePixelRatio, maxPixelRatio);
    this.renderer.setPixelRatio(pixelRatio);
    for (const { figures } of [this.drones, this.show]) {
      figures.setViewport(this.width, this.height, pixelRatio);
    }

    this.hall.setReflections(reflections);
  }

  private resize() {
    const container = this.canvas.parentElement;
    const width = container?.clientWidth ?? 0;
    const height = container?.clientHeight ?? 0;
    if (width === 0 || height === 0) {
      return;
    }

    this.width = width;
    this.height = height;
    if (width * height > this.judgedArea) {
      this.judgedArea = width * height;
      this.judgeAgain();
    }

    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.applyDetail();
    if (!this.framed) {
      this.fit();
    }

    this.requestFrame();
  }

  private draw(now: number) {
    this.hall.prepareFrame(this.camera);
    this.light.prepareFrame(this.renderer);
    this.renderer.render(this.scene, this.camera);
    this.labels.draw(
      this.previewing
        ? this.overlays.labels
        : [...this.overlays.labels, ...this.drones.labels],
      this.camera,
      this.width,
      this.height
    );
    // the time since a frame that nothing followed says nothing about speed
    const frameTime = now - (this.lastFrame ?? now);
    this.lastFrame = this.moving ? now : undefined;
    this.judge(frameTime);
    const { calls, triangles } = this.renderer.info.render;
    this.onFrame?.({
      frameTime,
      drawCalls: calls,
      triangles,
      detail: this.level,
    });
  }

  /** There is more to draw than when the computer was last found fast enough. */
  private judgeAgain() {
    if (this.isDetailAutomatic && this.level !== 'low') {
      this.speedCheck = new SpeedCheck();
    }
  }

  /** Steps down once when the computer cannot keep up. */
  private judge(frameTime: number) {
    const verdict = frameTime > 0 ? this.speedCheck?.add(frameTime) : undefined;
    if (verdict === undefined) {
      return;
    }

    this.speedCheck = undefined;
    if (verdict === 'slow') {
      this.level = 'low';
      this.applyDetail();
      this.requestFrame();
    }
  }
}
