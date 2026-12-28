import { type PerspectiveCamera, Vector3 } from 'three';

import { worldToScene } from '~/features/three-d/frame';
import type { Coordinate3D } from '~/utils/math';

export type Label = {
  text: string;
  /** World coordinates. */
  position: Coordinate3D;
  tone: 'plain' | 'problem';
};

const STYLE = `position: absolute; left: 0; top: 0; padding: 1px 5px;
  border-radius: 3px; background: rgb(8 12 18 / 72%); white-space: nowrap;
  font: 12px/1.3 sans-serif; pointer-events: none; will-change: transform;`;

const COLOR = { plain: '#dbe4ec', problem: '#ff9a8a' };

/** Distance from what a label belongs to, CSS pixels. */
const OFFSET = 12;

/** Texts beside drones and anchors, drawn by the browser. */
export class Labels {
  readonly element = document.createElement('div');
  private readonly point = new Vector3();

  constructor() {
    this.element.style.cssText =
      'position: absolute; inset: 0; overflow: hidden; pointer-events: none;';
  }

  draw(
    labels: Label[],
    camera: PerspectiveCamera,
    width: number,
    height: number
  ) {
    const { children } = this.element;
    while (children.length > labels.length) {
      children[children.length - 1].remove();
    }

    for (const [index, { text, position, tone }] of labels.entries()) {
      const label =
        (children[index] as HTMLElement | undefined) ?? this.addLabel();
      if (label.textContent !== text) {
        label.textContent = text;
      }

      this.point.fromArray(worldToScene(position)).project(camera);
      const x = ((this.point.x + 1) / 2) * width + OFFSET;
      const y = ((1 - this.point.y) / 2) * height - OFFSET;
      label.style.color = COLOR[tone];
      label.style.visibility =
        Math.abs(this.point.z) <= 1 ? 'visible' : 'hidden';
      label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-100%)`;
    }
  }

  private addLabel(): HTMLElement {
    const label = document.createElement('div');
    label.style.cssText = STYLE;
    this.element.append(label);
    return label;
  }
}
