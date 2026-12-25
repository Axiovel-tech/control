import { Color, Vector3 } from 'three';

import type { BakedShow } from '~/features/three-d/baked-show';
import { place, type Placement, worldToScene } from '~/features/three-d/frame';
import type { Coordinate3D } from '~/utils/math';

import { type DroneFigure, DroneFigures, MARK } from './drone-figures';
import type { DroneLight } from './drone-light';

export type ShownShow = {
  show: BakedShow;
  placement: Placement;
  /** Whether the show stands for the drones or only says where they belong. */
  style: 'preview' | 'ghosts';
  /** Show time in seconds, read for every picture. */
  getTime: () => number;
  isRunning: () => boolean;
};

/** The drones as the show plans them. */
export class ShowLayer {
  readonly figures = new DroneFigures();
  private shown?: ShownShow;
  private drones: DroneFigure[] = [];

  constructor(private readonly light: DroneLight) {}

  set(shown: ShownShow | undefined) {
    this.shown = shown;
    this.figures.setGhost(shown?.style === 'ghosts');
    this.drones = Array.from({ length: shown?.show.size ?? 0 }, () => ({
      position: new Vector3(),
      color: new Color(),
      mark: MARK.none,
    }));
  }

  /** Corners of the space that the show takes, in world coordinates. */
  get corners(): Coordinate3D[] {
    if (this.shown === undefined || !(this.shown.show.duration > 0)) {
      return [];
    }

    const { show, placement } = this.shown;
    const [min, max] = show.extent;
    return [min[0], max[0]].flatMap((x) =>
      [min[1], max[1]].flatMap((y) =>
        [min[2], max[2]].map((z) => place(placement, [x, y, z]))
      )
    );
  }

  /** Moves the drones. Returns whether the show goes on. */
  advance(): boolean {
    if (this.shown === undefined) {
      this.figures.draw([]);
      return false;
    }

    const { show, placement, style, getTime, isRunning } = this.shown;
    const time = getTime();
    const isOn = time >= 0 && time <= show.duration;
    const flying =
      style === 'preview' || isOn
        ? this.drones.filter((drone, index) => {
            const position = show.getPositionAt(index, time);
            if (position === undefined) {
              return false;
            }

            drone.position.fromArray(worldToScene(place(placement, position)));
            drone.color.setHex(show.getColorAt(index, time));
            return true;
          })
        : [];
    if (style === 'preview') {
      for (const { position, color } of flying) {
        this.light.add(position, color);
      }
    }

    this.figures.draw(flying);
    return isRunning() && isOn;
  }
}
