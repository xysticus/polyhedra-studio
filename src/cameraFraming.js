/**
 * Camera framing, between the camera(…) of the code and a camera.
 *
 * The code says where the camera looks from: azimuth and elevation (degrees) and distance, around a target
 * (target: the origin by default; `auto`: the middle of what was built, see autoFraming), or a position [x, y, z]
 * instead of those three; how much it is tilted about its line of sight (roll, degrees; positive: the camera leans to
 * the right, so the picture turns the other way); and its focal length (focal, millimetres, on a sensor 24 mm high, as
 * in Blender). A camera is a position, a target and an up vector, as three.js and the GLB export hold it.
 *
 * Any of these values may be an expression of t (timeExpr.js): the camera then moves over the animation (cameraAtTime).
 *
 * Plain arrays, no three.js: the studio, the hedra command and the tests share it.
 */
import { programAtTime } from './timeExpr.js';

const DEG = Math.PI / 180;

/** The azimuth of the view when the code has no camera(…). */
export const USUAL_AZIMUTH = 40.6;

export const DEFAULT_FRAMING = { azimuth: 35, elevation: 28, distance: 4.1 };
export const DEFAULT_FOV = 42;

/** The height of the sensor that the focal length is measured against, in millimetres: Blender's, sensor_fit VERTICAL. */
const SENSOR_HEIGHT = 24;

/** The vertical field of view (degrees) of a focal length (millimetres), and the other way. */
export const fovOfFocal = (focal) => (2 * Math.atan(SENSOR_HEIGHT / 2 / focal)) / DEG;
export const focalOfFov = (fov) => SENSOR_HEIGHT / 2 / Math.tan((fov * DEG) / 2);

/** The least and the most focal length: a field of 120° to one of 4.6°. */
export const FOCAL_RANGE = [7, 300];

/** The focal length of the view when the code says none: that of DEFAULT_FOV, 31.3 mm. */
export const DEFAULT_FOCAL = Math.round(focalOfFov(DEFAULT_FOV) * 10) / 10;
const FIT_MARGIN = 1.1;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? scale(a, 1 / l) : [0, 0, 0];
};
const round = (x, digits) => {
  const k = 10 ** digits;
  return Math.round(x * k) / k;
};

/** Whether the code says where the camera is: the film then follows it, and the view comes back to it. */
export const isFramed = (camera = {}) => ['azimuth', 'elevation', 'distance', 'position', 'target', 'roll'].some((k) => camera[k] !== undefined);

/** The camera(…) settings that keep a framing (framingFromCamera), those of `camera` it does not say staying: focal. */
export function keptCamera(camera, { azimuth, elevation, distance, target, roll }) {
  const { focal } = camera ?? {};
  return {
    azimuth: round(azimuth, 1),
    elevation: round(elevation, 1),
    distance: round(distance, 2),
    ...(target.some((x) => Math.abs(x) >= 0.005) ? { target: target.map((x) => round(x, 2)) } : {}),
    ...(Math.abs(roll) >= 0.05 ? { roll: round(roll, 1) } : {}),
    ...(focal === undefined ? {} : { focal }),
  };
}

/** The upright up vector for a camera looking along `forward`, and its right vector. */
function uprightBasis(forward) {
  let up = sub([0, 1, 0], scale(forward, forward[1]));
  // looking straight up or down: the vertical gives no up; any horizontal one will do
  if (len(up) < 1e-9) up = sub([0, 0, -1], scale(forward, forward[2]));
  up = norm(up);
  return { up, right: norm(cross(forward, up)) };
}

/** Whether a camera made by cameraFromFraming leans: its up vector is not the vertical one. */
export function isRolled(up) {
  return Array.isArray(up) && Math.abs(up[0]) + Math.abs(up[2]) > 1e-6;
}

/**
 * The camera(…) settings at time t, as plain numbers, kept within the limits of the code (an expression may go past
 * them on its way). The focal length gives `fov`, the vertical field of view in degrees, which the cameras take.
 */
export function cameraAtTime(camera = {}, t = 0) {
  const out = { ...programAtTime({ camera }, t).camera };
  if (out.distance !== undefined) out.distance = Math.max(0.2, out.distance);
  if (out.elevation !== undefined) out.elevation = Math.max(-85, Math.min(85, out.elevation));
  if (out.focal !== undefined) {
    out.focal = Math.max(FOCAL_RANGE[0], Math.min(FOCAL_RANGE[1], out.focal));
    out.fov = fovOfFocal(out.focal);
  }
  return out;
}

/**
 * A camera from the code: { position, target, up }. Missing angles and distance take `defaults` (DEFAULT_FRAMING);
 * a position, when there is one, stands in for them. `targetOffset` moves the target, the camera with it (the lift of
 * a posed model).
 */
export function cameraFromFraming(framing = {}, { defaults = DEFAULT_FRAMING, targetOffset = [0, 0, 0] } = {}) {
  const azimuth = framing.azimuth ?? defaults.azimuth;
  const elevation = Math.max(-85, Math.min(85, framing.elevation ?? defaults.elevation));
  const distance = framing.distance ?? defaults.distance;
  const t = Array.isArray(framing.target) ? framing.target : [0, 0, 0];
  const target = [t[0] + targetOffset[0], t[1] + targetOffset[1], t[2] + targetOffset[2]];
  const az = azimuth * DEG;
  const el = elevation * DEG;
  const position = Array.isArray(framing.position)
    ? framing.position.map((x, i) => x + targetOffset[i])
    : [
      target[0] + distance * Math.cos(el) * Math.sin(az),
      target[1] + distance * Math.sin(el),
      target[2] + distance * Math.cos(el) * Math.cos(az),
    ];
  // a position on the target itself looks nowhere: from the usual side, a little away
  if (len(sub(target, position)) < 1e-9) position[2] += 1e-3;
  const forward = norm(sub(target, position));
  // without roll, the vertical itself: an orbit camera keeps it, when a leaning up vector needs free rotation
  if (!framing.roll) return { position, target, up: [0, 1, 0] };
  const { up: upright, right } = uprightBasis(forward);
  const r = framing.roll * DEG;
  const up = [0, 1, 2].map((i) => upright[i] * Math.cos(r) + right[i] * Math.sin(r));
  return { position, target, up };
}

/** The directives of a camera { position, target, up }: azimuth, elevation, distance, target and roll, rounded. */
export function framingFromCamera({ position, target = [0, 0, 0], up = [0, 1, 0] }) {
  const offset = sub(position, target);
  const distance = len(offset) || 1;
  const elevation = Math.asin(Math.max(-1, Math.min(1, offset[1] / distance))) / DEG;
  const azimuth = Math.atan2(offset[0], offset[2]) / DEG;
  const forward = scale(offset, -1 / distance);
  const { up: upright, right } = uprightBasis(forward);
  // the camera's up, put square to its line of sight, then measured against the upright one
  const u = norm(sub(up, scale(forward, dot(up, forward))));
  const roll = Math.atan2(dot(u, right), dot(u, upright)) / DEG;
  return {
    azimuth: round(azimuth, 2),
    elevation: round(elevation, 2),
    distance: round(distance, 3),
    target: target.map((x) => round(x, 3)),
    roll: round(roll, 2),
  };
}

/**
 * The framing of one image of a moving camera, with target: auto measured once for the whole animation:
 * `held` is the autoFraming it gave, whose target, and distance when none is written, stay put while the model grows.
 */
export function heldFraming(framing, held) {
  if (framing.target !== 'auto') return framing;
  return { ...framing, target: held.target, distance: framing.distance ?? held.distance };
}

/**
 * Where a model lies: the middle of its bounding box and the radius of the sphere around that middle that holds it.
 * `eachPoint(visit)` calls visit(x, y, z) for every point; it is called twice. Null without any point.
 */
export function extentOfPoints(eachPoint) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  eachPoint((x, y, z) => {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) return;
    const p = [x, y, z];
    for (let i = 0; i < 3; i++) {
      if (p[i] < min[i]) min[i] = p[i];
      if (p[i] > max[i]) max[i] = p[i];
    }
  });
  if (!(min[0] <= max[0])) return null;
  const centre = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
  let r2 = 0;
  eachPoint((x, y, z) => {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) return;
    const d2 = (x - centre[0]) ** 2 + (y - centre[1]) ** 2 + (z - centre[2]) ** 2;
    if (d2 > r2) r2 = d2;
  });
  return { centre, radius: Math.sqrt(r2) };
}

/**
 * The framing with target: auto made plain: the target is the middle of the model (`extent`, from
 * extentOfPoints), and without distance or position, the camera stands just far enough for the sphere that holds the model
 * to fit in its field of view (`fov`, vertical, degrees; `aspect`, width over height: a tall picture is narrower than
 * high), with a margin. Any other framing is returned as is.
 */
export function autoFraming(framing = {}, extent, { fov = DEFAULT_FOV, aspect = 1 } = {}) {
  if (framing.target !== 'auto') return framing;
  const { target, ...rest } = framing;
  if (!extent) return rest;
  const half = Math.min(fov / 2, Math.atan(Math.tan((fov / 2) * DEG) * aspect) / DEG);
  return {
    ...rest,
    target: extent.centre.map((x) => round(x, 3)),
    distance: framing.distance ?? (framing.position ? undefined : round((FIT_MARGIN * Math.max(extent.radius, 0.05)) / Math.sin(half * DEG), 3)),
  };
}
