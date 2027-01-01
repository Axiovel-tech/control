import { Color, type PerspectiveCamera, Vector3 } from 'three';

import { worldToScene } from '~/features/three-d/frame';
import type { Coordinate3D } from '~/utils/math';

import { type DroneFigure, DroneFigures, MARK } from './drone-figures';
import type { DroneLight } from './drone-light';
import { DroneMotion } from './drone-motion';
import type { Label } from './labels';

export type DroneReport = {
  id: string;
  /** World coordinates; undefined while the drone has no position. */
  position?: Coordinate3D;
  /** Colour of the light as an sRGB hex value. */
  color: number;
  selected: boolean;
  /** Whether the drone went silent, so its position is an old one. */
  old: boolean;
  /** Whether the drone is somewhere it should not be. */
  problem: boolean;
  /** Text beside the drone, empty for none. */
  label: string;
};

type Drone = DroneFigure & {
  motion: DroneMotion;
  hex: number;
  label: string;
};

/** How close to a drone the pointer has to be, CSS pixels. */
const PICK_RADIUS = 18;

/** The drones as they are reported. */
export class DroneLayer {
  readonly figures = new DroneFigures();
  private readonly drones = new Map<string, Drone>();
  private readonly point = new Vector3();

  constructor(private readonly light: DroneLight) {}

  /**
   * Takes the drones that were reported. Returns whether the picture changed.
   */
  report(reports: DroneReport[], now: number): boolean {
    let changed = false;
    for (const report of reports) {
      changed = this.reportOne(report, now) || changed;
    }

    return changed;
  }

  remove(ids: string[]): boolean {
    return ids.map((id) => this.drones.delete(id)).includes(true);
  }

  clear() {
    this.drones.clear();
  }

  get positions(): Coordinate3D[] {
    return [...this.drones.values()].map(({ motion }) => motion.position);
  }

  get labels(): Label[] {
    return [...this.drones.values()]
      .filter(({ label }) => label !== '')
      .map(({ label, mark, motion }) => ({
        text: label,
        position: motion.position,
        tone: mark >= MARK.old ? 'problem' : 'plain',
      }));
  }

  /** Moves the drones. Returns whether any is still on its way. */
  advance(now: number): boolean {
    let moving = false;
    for (const { motion } of this.drones.values()) {
      moving = motion.advance(now) || moving;
    }

    const drones = [...this.drones.values()];
    for (const { motion, position, color } of drones) {
      position.fromArray(worldToScene(motion.position));
      this.light.add(position, color);
    }

    this.figures.draw(drones);
    return moving;
  }

  /** The drone nearest to a point of the picture, in CSS pixels. */
  pick(
    x: number,
    y: number,
    camera: PerspectiveCamera,
    width: number,
    height: number
  ): string | undefined {
    let nearest: string | undefined;
    let best = PICK_RADIUS;
    for (const [id, { motion }] of this.drones) {
      this.point.fromArray(worldToScene(motion.position)).project(camera);
      const distance = Math.hypot(
        ((this.point.x + 1) / 2) * width - x,
        ((1 - this.point.y) / 2) * height - y
      );
      if (Math.abs(this.point.z) <= 1 && distance < best) {
        best = distance;
        nearest = id;
      }
    }

    return nearest;
  }

  private reportOne(
    { id, position, color, selected, old, problem, label }: DroneReport,
    now: number
  ): boolean {
    const drone = this.drones.get(id);
    if (position === undefined) {
      return this.drones.delete(id);
    }

    const mark = problem
      ? MARK.problem
      : old
        ? MARK.old
        : selected
          ? MARK.selected
          : MARK.none;
    if (drone === undefined) {
      this.drones.set(id, {
        motion: new DroneMotion(position, now),
        position: new Vector3(),
        color: new Color(color),
        hex: color,
        label,
        mark,
      });
      return true;
    }

    const moved = drone.motion.report(position, now);
    const repainted =
      drone.hex !== color || drone.mark !== mark || drone.label !== label;
    if (repainted) {
      drone.color.setHex(color);
      drone.hex = color;
      drone.mark = mark;
      drone.label = label;
    }

    return moved || repainted;
  }
}
