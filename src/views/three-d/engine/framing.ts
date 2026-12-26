import {
  type Box3,
  Euler,
  MathUtils,
  type PerspectiveCamera,
  Vector3,
} from 'three';

/** Raised three-quarter view: down by 32 degrees, 35 degrees off the axis. */
const VIEW = new Euler(
  MathUtils.degToRad(-32),
  MathUtils.degToRad(35),
  0,
  'YXZ'
);

/** Free space around the framed box, as a share of the picture. */
const PADDING = 1.08;

/**
 * Moves the camera to the raised three-quarter view that just holds the box.
 * Returns the point it looks at.
 */
export const frameBox = (camera: PerspectiveCamera, box: Box3): Vector3 => {
  const target = box.getCenter(new Vector3());
  camera.rotation.copy(VIEW);
  const toCamera = camera.quaternion.clone().invert();
  const slopeY = Math.tan(MathUtils.degToRad(camera.fov / 2)) / PADDING;
  const slopeX = slopeY * camera.aspect;

  let distance = 0;
  for (let corner = 0; corner < 8; corner++) {
    const point = new Vector3(
      corner & 1 ? box.max.x : box.min.x,
      corner & 2 ? box.max.y : box.min.y,
      corner & 4 ? box.max.z : box.min.z
    )
      .sub(target)
      .applyQuaternion(toCamera);
    distance = Math.max(
      distance,
      point.z + Math.abs(point.x) / slopeX,
      point.z + Math.abs(point.y) / slopeY
    );
  }

  camera.position
    .set(0, 0, distance)
    .applyQuaternion(camera.quaternion)
    .add(target);
  camera.updateMatrixWorld();
  return target;
};
