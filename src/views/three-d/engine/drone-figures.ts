import {
  AddEquation,
  type Color,
  CustomBlending,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  type Vector3,
} from 'three';

export const MARK = { none: 0, selected: 1, old: 2, problem: 3 };

export type DroneFigure = {
  /** Scene coordinates. */
  position: Vector3;
  color: Color;
  mark: number;
};

/** Size of a drone, metres. */
const BODY = { radius: 0.08, height: 0.035 };

const glowVertexShader = `
attribute vec3 iPosition;
attribute vec3 iColor;
attribute float iMark;
uniform vec2 uViewport;
uniform float uPixelRatio;
varying vec2 vOffset;
varying vec3 vColor;
varying float vMark;
varying float vHalo;
const float REACH = 9.0;
void main() {
  vec4 seenFrom = viewMatrix * vec4(iPosition, 1.0);
  // in front of the body, which would cover its own light
  seenFrom.xyz -= normalize(seenFrom.xyz) * 0.12;
  vec4 center = projectionMatrix * seenFrom;
  float seen = 0.045 * projectionMatrix[1][1] * uViewport.y * 0.5 / max(center.w, 0.01);
  float radius = max(seen, 2.2 * uPixelRatio);
  // a drone too far away to be seen in its true size has less light to spread
  vHalo = seen / radius;
  vOffset = position.xy * 2.0 * REACH;
  vColor = iColor;
  vMark = iMark;
  gl_Position = center;
  gl_Position.xy += vOffset * radius * 2.0 / uViewport * center.w;
}`;

const glowFragmentShader = `
varying vec2 vOffset;
varying vec3 vColor;
varying float vMark;
varying float vHalo;
uniform bool uGhost;
void main() {
  float away = length(vOffset);
  if (uGhost) {
    float circle = 1.0 - smoothstep(0.2, 0.5, abs(away - 3.0));
    gl_FragColor = vec4(vec3(0.5, 0.58, 0.65), 1.0) * circle * 0.6 * mix(0.4, 1.0, vHalo);
    #include <colorspace_fragment>
    return;
  }

  float strength = max(vColor.r, max(vColor.g, vColor.b));
  float core = 1.0 - smoothstep(0.7, 1.3, away);
  float edge = 1.0 - smoothstep(6.0, 9.0, away);
  float halo = 0.55 * vHalo * exp(-0.75 * away) * edge;
  vec3 light = mix(vColor, vec3(strength), 0.8) * core + vColor * halo * (1.0 - core);
  float ring = vMark > 0.5
    ? 1.0 - smoothstep(0.25, 0.6, abs(away - 4.5))
    : 0.0;
  vec3 ringColor = vMark > 2.5
    ? vec3(1.0, 0.12, 0.08)
    : vMark > 1.5 ? vec3(1.0, 0.45, 0.05) : vec3(0.16, 0.75, 0.91);
  gl_FragColor = vec4(mix(light, ringColor, ring), 1.0);
  #include <colorspace_fragment>
  float shine = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
  gl_FragColor.a = max(shine, ring);
}`;

/**
 * Pictures of drones: one draw for all bodies and one for all lights. Ghosts
 * are rings without a body, which leave the light inside them as it is.
 */
export class DroneFigures {
  readonly object = new Group();
  private readonly bodyGeometry = new CylinderGeometry(
    BODY.radius,
    BODY.radius,
    BODY.height,
    12
  );

  private readonly bodyMaterial = new MeshBasicMaterial({ color: 0x49515c });
  private readonly viewport = { value: new Vector2(1, 1) };
  private readonly pixelRatio = { value: 1 };
  private readonly ghost = { value: false };
  private readonly glowMaterial = new ShaderMaterial({
    vertexShader: glowVertexShader,
    fragmentShader: glowFragmentShader,
    uniforms: {
      uViewport: this.viewport,
      uPixelRatio: this.pixelRatio,
      uGhost: this.ghost,
    },
    transparent: true,
    depthWrite: false,
    // lights that overlap keep their colour, and a mark covers what is behind it
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });

  private bodies?: InstancedMesh;
  private glows?: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private capacity = 0;
  private readonly matrix = new Matrix4();

  setGhost(ghost: boolean) {
    this.ghost.value = ghost;
    if (this.bodies !== undefined) {
      this.bodies.visible = !ghost;
    }
  }

  setViewport(width: number, height: number, pixelRatio: number) {
    this.viewport.value.set(width * pixelRatio, height * pixelRatio);
    this.pixelRatio.value = pixelRatio;
  }

  draw(figures: DroneFigure[]) {
    this.reserve(figures.length);
    const { bodies, glows } = this;
    if (bodies === undefined || glows === undefined) {
      return;
    }

    const { iPosition, iColor, iMark } = glows.geometry.attributes;
    for (const [index, { position, color, mark }] of figures.entries()) {
      this.matrix.makeTranslation(position);
      bodies.setMatrixAt(index, this.matrix);
      iPosition.setXYZ(index, position.x, position.y, position.z);
      iColor.setXYZ(index, color.r, color.g, color.b);
      iMark.setX(index, mark);
    }

    bodies.count = figures.length;
    glows.geometry.instanceCount = figures.length;
    bodies.instanceMatrix.needsUpdate = true;
    iPosition.needsUpdate = true;
    iColor.needsUpdate = true;
    iMark.needsUpdate = true;
  }

  dispose() {
    this.release();
    this.bodyGeometry.dispose();
    this.bodyMaterial.dispose();
    this.glowMaterial.dispose();
  }

  /** Makes room for a number of drones, in steps to avoid rebuilding often. */
  private reserve(count: number) {
    if (count <= this.capacity) {
      return;
    }

    this.release();
    this.capacity = Math.ceil(count / 32) * 32;
    this.bodies = new InstancedMesh(
      this.bodyGeometry,
      this.bodyMaterial,
      this.capacity
    );
    this.bodies.visible = !this.ghost.value;

    const quad = new PlaneGeometry();
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    for (const [name, size] of [
      ['iPosition', 3],
      ['iColor', 3],
      ['iMark', 1],
    ] as const) {
      const attribute = new InstancedBufferAttribute(
        new Float32Array(this.capacity * size),
        size
      );
      attribute.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
    }

    this.glows = new Mesh(geometry, this.glowMaterial);
    for (const mesh of [this.bodies, this.glows]) {
      // the geometry holds one drone at the origin, whose bounds say nothing
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
  }

  private release() {
    if (this.bodies !== undefined && this.glows !== undefined) {
      this.object.remove(this.bodies, this.glows);
      this.bodies.dispose();
      this.glows.geometry.dispose();
    }

    this.capacity = 0;
  }
}
