/**
 * @file The light that the drones throw on the hall: a pool of their colour on
 * every surface near them, and their reflection in polished ones.
 *
 * A light of three.js for each drone would recompile the shaders whenever one
 * joins, and cost far more.
 */

import {
  Color,
  type IUniform,
  type MeshStandardMaterial,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';

import type { HallBounds } from './bounds';
import { LIGHT_VOLUME_GLSL, LightVolume } from './light-volume';

/** Drones beyond this number fly without lighting the hall. */
export const MAX_LIGHTS = 64;

const VERTEX_HEAD = 'varying vec3 vHallPosition;\n#include <common>';
const VERTEX_BODY = `#include <project_vertex>
vHallPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;`;

const FRAGMENT_HEAD = `
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform int uLightCount;
uniform vec3 uLightPosition[MAX_LIGHTS];
uniform vec3 uLightColor[MAX_LIGHTS];
uniform float uPool;
uniform float uPolish;
uniform float uGridStep;
uniform float uGridStrength;
varying vec3 vHallPosition;
#include <common>
${LIGHT_VOLUME_GLSL}`;

const FRAGMENT_BODY = `
{
  vec3 surface = inverseTransformDirection(normal, viewMatrix);
  vec3 pool = lightOfDrones(vHallPosition, surface);
  vec3 glint = vec3(0.0);
  if (uPolish > 0.0) {
    vec3 toCamera = normalize(cameraPosition - vHallPosition);
    for (int i = 0; i < MAX_LIGHTS; i++) {
      if (i >= uLightCount) break;
      // between light and camera, which draws a reflection out towards the viewer
      vec3 between = normalize(normalize(uLightPosition[i] - vHallPosition) + toCamera);
      glint += uLightColor[i] * exp((dot(surface, between) - 1.0) * 5000.0);
    }
  }
  outgoingLight += diffuseColor.rgb * pool * uPool + glint * uPolish;

  if (uGridStrength > 0.0) {
    vec2 cell = vHallPosition.xz / uGridStep;
    vec2 width = fwidth(cell);
    vec2 line = 1.0 - min(abs(fract(cell - 0.5) - 0.5) / max(width, vec2(1e-5)), 1.0);
    float fade = 1.0 - smoothstep(0.1, 0.5, max(width.x, width.y));
    outgoingLight += vec3(0.45, 0.65, 0.75) * max(line.x, line.y) * fade * uGridStrength;
  }
}
#include <opaque_fragment>`;

export type SurfaceUniforms = {
  /** Strength of the drones' light, which suits dark plain surfaces at 5. */
  uPool: IUniform<number>;
  /** Strength of the drones' reflections, 0 for a matt surface. */
  uPolish: IUniform<number>;
  /** Distance between grid lines, metres. */
  uGridStep: IUniform<number>;
  uGridStrength: IUniform<number>;
};

export class DroneLight {
  private readonly count = { value: 0 };
  private readonly positions = {
    value: Array.from({ length: MAX_LIGHTS }, () => new Vector3()),
  };

  private readonly colors = {
    value: Array.from({ length: MAX_LIGHTS }, () => new Color(0)),
  };

  private readonly lights = {
    uLightCount: this.count,
    uLightPosition: this.positions,
    uLightColor: this.colors,
  };

  private readonly volume = new LightVolume(this.lights, MAX_LIGHTS);

  /** Tells which hall the light has to reach. */
  setBounds(bounds: HallBounds) {
    this.volume.setBounds(bounds);
  }

  /** Works out the light of a frame, once all lights were added. */
  prepareFrame(renderer: WebGLRenderer) {
    this.volume.update(renderer);
  }

  dispose() {
    this.volume.dispose();
  }

  /** Starts a new set of lights; call before adding those of a frame. */
  clear() {
    this.count.value = 0;
  }

  add(position: Vector3, color: Color) {
    const index = this.count.value;
    if (index < MAX_LIGHTS && color.r + color.g + color.b > 0) {
      this.positions.value[index].copy(position);
      this.colors.value[index].copy(color);
      this.count.value = index + 1;
    }
  }

  /** Makes a material receive the light of the drones. */
  illuminate(material: MeshStandardMaterial): SurfaceUniforms {
    const own: SurfaceUniforms = {
      uPool: { value: 5 },
      uPolish: { value: 0 },
      uGridStep: { value: 1 },
      uGridStrength: { value: 0 },
    };
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, own, this.lights, this.volume.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', VERTEX_HEAD)
        .replace('#include <project_vertex>', VERTEX_BODY);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', FRAGMENT_HEAD)
        .replace('#include <opaque_fragment>', FRAGMENT_BODY);
    };
    material.customProgramCacheKey = () => 'drone-light';
    return own;
  }
}
