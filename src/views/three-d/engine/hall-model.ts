/**
 * @file Loads the model of a hall with its textures and baked light.
 *
 * The browser may not fetch from memory under the app's content policy, which
 * is how the glTF loader reads pictures by default, so they are decoded here.
 */

import {
  type BufferGeometry,
  type Group,
  LinearMipmapLinearFilter,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three';
import {
  type GLTF,
  GLTFLoader,
  type GLTFParser,
} from 'three/addons/loaders/GLTFLoader.js';

/** Reads a file of the package; the pictures in the wanted size. */
export type HallFiles = {
  model: () => Promise<ArrayBuffer>;
  picture: (path: string) => Promise<ArrayBuffer>;
};

type Lightmap = { file: string; intensity: number };

export type HallModel = {
  scene: Group;
  dispose: () => void;
};

const ANISOTROPY = 4;

const unzip = async (data: ArrayBuffer): Promise<ArrayBuffer> =>
  new Response(
    new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  ).arrayBuffer();

const decode = async (data: ArrayBuffer): Promise<Texture> => {
  const texture = new Texture(
    await createImageBitmap(new Blob([data], { type: 'image/webp' }), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
  );
  texture.flipY = false;
  texture.anisotropy = ANISOTROPY;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
};

const lightmapOf = (object: Object3D | null): Lightmap | undefined =>
  object === null
    ? undefined
    : ((object.userData.lightmap as Lightmap | undefined) ??
      lightmapOf(object.parent));

type HallMesh = Mesh<BufferGeometry, MeshStandardMaterial>;

const meshesOf = (scene: Object3D): HallMesh[] => {
  const meshes: HallMesh[] = [];
  scene.traverse((object) => {
    if (object instanceof Mesh) {
      meshes.push(object as HallMesh);
    }
  });
  return meshes;
};

/** Gives every mesh its baked light. Meshes with the same light share it. */
const applyLightmaps = (
  meshes: HallMesh[],
  lightmaps: Map<string, Texture>
) => {
  const materials = new Map<string, MeshStandardMaterial>();
  const taken = new Set<MeshStandardMaterial>();
  for (const mesh of meshes) {
    const lightmap = lightmapOf(mesh);
    const texture = lightmap && lightmaps.get(lightmap.file);
    if (!lightmap || !texture || !mesh.geometry.hasAttribute('uv1')) {
      continue;
    }

    const original = mesh.material;
    const key = `${original.uuid} ${lightmap.file}`;
    let material = materials.get(key);
    if (material === undefined) {
      // parts of the hall share a material but not their light
      material = taken.has(original) ? original.clone() : original;
      taken.add(original);
      material.lightMap = texture;
      material.lightMapIntensity = lightmap.intensity;
      materials.set(key, material);
    }

    mesh.material = material;
  }
};

const loadScene = async (
  files: HallFiles,
  textures: Set<Texture>
): Promise<GLTF> => {
  const loader = new GLTFLoader();
  loader.register((parser: GLTFParser) => ({
    name: 'stored-pictures',
    async loadTexture(index: number) {
      const { source } = parser.json.textures[index] as { source: number };
      const { uri } = parser.json.images[source] as { uri: string };
      const texture = await decode(await files.picture(uri));
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
      textures.add(texture);
      return texture;
    },
  }));
  return loader.parseAsync(await unzip(await files.model()), '');
};

export const loadHallModel = async (files: HallFiles): Promise<HallModel> => {
  const textures = new Set<Texture>();
  const { scene } = await loadScene(files, textures);
  const meshes = meshesOf(scene);
  const names = new Set(meshes.flatMap((mesh) => lightmapOf(mesh)?.file ?? []));
  const lightmaps = new Map(
    await Promise.all(
      [...names].map(async (name) => {
        const texture = await decode(await files.picture(name));
        texture.colorSpace = SRGBColorSpace;
        texture.channel = 1;
        textures.add(texture);
        return [name, texture] as const;
      })
    )
  );
  applyLightmaps(meshes, lightmaps);
  return {
    scene,
    dispose() {
      for (const { geometry, material } of meshes) {
        geometry.dispose();
        material.dispose();
      }

      for (const texture of textures) {
        (texture.image as ImageBitmap).close();
        texture.dispose();
      }
    },
  };
};
