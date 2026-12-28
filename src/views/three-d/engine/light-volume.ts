/**
 * @file The light of all drones in every part of the hall, worked out once per
 * frame on a coarse grid. Surfaces look it up, which costs the same whatever
 * the number of drones.
 *
 * The grid is kept in flat textures, its layers side by side: one with the
 * colour that arrives in a cell, one with the direction it comes from.
 */

import {
  HalfFloatType,
  type IUniform,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

import type { HallBounds } from './bounds';

/** Smallest size of a cell, metres. */
const CELL = 0.5;

/** Most cells along one side; larger halls get larger cells. */
const MOST_CELLS = 96;

const vertexShader = `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = `
uniform int uLightCount;
uniform vec3 uLightPosition[MAX_LIGHTS];
uniform vec3 uLightColor[MAX_LIGHTS];
uniform vec3 uVolumeOrigin;
uniform vec3 uVolumeCells;
uniform float uVolumeCell;
layout(location = 0) out vec4 arriving;
layout(location = 1) out vec4 from;
void main() {
  vec2 texel = floor(gl_FragCoord.xy);
  vec3 cell = vec3(mod(texel.x, uVolumeCells.x), floor(texel.x / uVolumeCells.x), texel.y);
  vec3 place = uVolumeOrigin + cell * uVolumeCell;
  vec3 color = vec3(0.0);
  vec3 direction = vec3(0.0);
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uLightCount) break;
    vec3 ray = uLightPosition[i] - place;
    float squared = dot(ray, ray);
    vec3 light = uLightColor[i] / (squared + 0.3);
    color += light;
    direction += ray * inversesqrt(squared + 0.01) * (light.r + light.g + light.b);
  }
  arriving = vec4(color, 1.0);
  from = vec4(direction / max(color.r + color.g + color.b, 1e-5), 1.0);
}`;

/** GLSL for the surfaces: light that arrives at a place, facing a way. */
export const LIGHT_VOLUME_GLSL = `
uniform sampler2D uVolumeColor;
uniform sampler2D uVolumeDirection;
uniform vec3 uVolumeOrigin;
uniform vec3 uVolumeCells;
uniform float uVolumeCell;
vec3 lightOfDrones(vec3 place, vec3 facing) {
  vec3 cell = clamp((place - uVolumeOrigin) / uVolumeCell, vec3(0.0), uVolumeCells - 1.0);
  float below = floor(cell.y);
  float above = min(below + 1.0, uVolumeCells.y - 1.0);
  vec2 size = vec2(uVolumeCells.x * uVolumeCells.y, uVolumeCells.z);
  vec2 low = (vec2(cell.x + below * uVolumeCells.x, cell.z) + 0.5) / size;
  vec2 high = (vec2(cell.x + above * uVolumeCells.x, cell.z) + 0.5) / size;
  float share = cell.y - below;
  vec3 color = mix(texture2D(uVolumeColor, low), texture2D(uVolumeColor, high), share).rgb;
  vec3 from = mix(texture2D(uVolumeDirection, low), texture2D(uVolumeDirection, high), share).xyz;
  return color * max(0.25 + 0.75 * dot(facing, from), 0.0);
}`;

export type LightUniforms = Record<
  'uLightCount' | 'uLightPosition' | 'uLightColor',
  IUniform
>;

export class LightVolume {
  readonly uniforms = {
    uVolumeColor: { value: null } as IUniform,
    uVolumeDirection: { value: null } as IUniform,
    uVolumeOrigin: { value: new Vector3() },
    uVolumeCells: { value: new Vector3(1, 1, 1) },
    uVolumeCell: { value: CELL },
  };

  private readonly target = new WebGLRenderTarget(1, 1, {
    count: 2,
    type: HalfFloatType,
    depthBuffer: false,
  });

  private readonly camera = new OrthographicCamera();
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(lights: LightUniforms, mostLights: number) {
    const { uVolumeOrigin, uVolumeCells, uVolumeCell } = this.uniforms;
    this.quad = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        glslVersion: '300 es',
        defines: { MAX_LIGHTS: mostLights },
        uniforms: { ...lights, uVolumeOrigin, uVolumeCells, uVolumeCell },
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.quad.frustumCulled = false;
    [this.uniforms.uVolumeColor.value, this.uniforms.uVolumeDirection.value] =
      this.target.textures;
  }

  /** Spreads the grid over a hall. */
  setBounds({ min, max, height }: HallBounds) {
    const size = [max[0] - min[0], height, max[1] - min[1]];
    const cell = Math.max(CELL, Math.max(...size) / (MOST_CELLS - 1));
    const [x, y, z] = size.map((length) => Math.ceil(length / cell) + 1);
    this.uniforms.uVolumeCell.value = cell;
    this.uniforms.uVolumeCells.value.set(x, y, z);
    // the lowest cells are centred on the floor, where the light matters most
    this.uniforms.uVolumeOrigin.value.set(min[0], 0, -max[1]);
    this.target.setSize(x * y, z);
  }

  update(renderer: WebGLRenderer) {
    renderer.setRenderTarget(this.target);
    renderer.render(this.quad, this.camera);
    renderer.setRenderTarget(null);
  }

  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
