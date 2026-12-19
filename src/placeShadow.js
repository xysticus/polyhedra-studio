/**
 * The shadow of the model in a place (studio { place(…) }), in the view. The light comes from the whole image: from its
 * sun, if it has one, and from everywhere around. Two parts:
 *   - the sun is taken out of the image and becomes a lamp, which throws shadows of the model on itself (keyShadow.js);
 *   - on the table, or on the ground under a socle, the light of the place is followed from some hundred directions,
 *     the brightest parts giving the most: the share that the model hides is a soft shadow, or a sharp one in the sun.
 * The photo and the Blender render trace rays, and need neither on the table; the photo takes the ground from here.
 */
import * as THREE from 'three';

// what shines more than this belongs to the sun, when it is most of the light and gathered in one spot
const SUN_FROM = 10;
const SUN_SHARE = 0.5;
const SUN_SPREAD = 15; // degrees
const DIRECTIONS = 128;
const MAP_SIZE = 1024;

/** The ground that takes the shadow, in radii of the model. */
export const GROUND_RADIUS = 7;

const luminance = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Calls visit(direction, [r, g, b], solid angle, index) for each pixel of a panorama, RGBA half floats, its top first. */
function eachPixel({ data, width, height }, visit) {
  const size = Math.PI / height;
  for (let j = 0; j < height; j++) {
    const elevation = (0.5 - (j + 0.5) / height) * Math.PI;
    const [up, flat] = [Math.sin(elevation), Math.cos(elevation)];
    for (let i = 0; i < width; i++) {
      const a = ((i + 0.5) / width - 0.5) * 2 * Math.PI;
      const o = 4 * (j * width + i);
      const rgb = [0, 1, 2].map((k) => THREE.DataUtils.fromHalfFloat(data[o + k]));
      visit([flat * Math.cos(a), up, flat * Math.sin(a)], rgb, size * size * flat, o);
    }
  }
}

/**
 * The sun of a panorama: { direction, color: [r, g, b], spread } (the light it gives a surface facing it, its
 * width in degrees), or null when the
 * light comes from all around.
 */
export function sunOf(panorama) {
  const direction = new THREE.Vector3();
  const color = [0, 0, 0];
  const spots = [];
  let [sun, all] = [0, 0];
  eachPixel(panorama, (d, rgb, angle) => {
    const light = luminance(...rgb);
    if (d[1] > 0) all += light * angle * d[1];
    if (light <= SUN_FROM) return;
    const over = 1 - SUN_FROM / light;
    rgb.forEach((v, k) => { color[k] += v * over * angle; });
    direction.addScaledVector(new THREE.Vector3(...d), light * over * angle);
    if (d[1] > 0) sun += light * over * angle * d[1];
    spots.push([d, light * over * angle]);
  });
  if (sun < SUN_SHARE * all) return null;
  direction.normalize();
  const weight = spots.reduce((s, [, w]) => s + w, 0);
  const spread = Math.sqrt(spots.reduce((s, [d, w]) => s + w * direction.angleTo(new THREE.Vector3(...d)) ** 2, 0) / weight);
  const degrees = THREE.MathUtils.radToDeg(spread);
  return degrees < SUN_SPREAD ? { direction, color, spread: degrees } : null;
}

/** The same panorama without its sun, as a texture: a copy. */
export function withoutSun(texture) {
  const { data, width, height } = texture.image;
  const copy = data.slice();
  eachPixel(texture.image, (_, rgb, __, o) => {
    const light = luminance(...rgb);
    if (light > SUN_FROM) rgb.forEach((v, k) => { copy[o + k] = THREE.DataUtils.toHalfFloat((v * SUN_FROM) / light); });
  });
  const out = new THREE.DataTexture(copy, width, height, texture.format, texture.type, texture.mapping);
  for (const key of ['flipY', 'minFilter', 'magFilter', 'wrapS', 'colorSpace']) out[key] = texture[key];
  out.needsUpdate = true;
  return out;
}

/**
 * Where the light that falls on a level surface comes from: [{ direction, weight: [r, g, b] }], the weights of each
 * colour making 1. Drawn evenly along the light: a bright spot is drawn many times, as one direction that weighs more.
 * The brightest spots have half of the draws at most: the rest of the light, all that is left in a shadow, needs the
 * others. `sunless`: leaves out the light of the sun, which a lamp already gives.
 */
export function lightDirections(panorama, { count = DIRECTIONS, sunless = false } = {}) {
  const parts = [{ pixels: [], total: 0 }, { pixels: [], total: 0 }]; // the place, and its brightest spots
  eachPixel(panorama, (direction, rgb, angle) => {
    if (direction[1] <= 0.02) return;
    const light = luminance(...rgb);
    const kept = sunless && light > SUN_FROM ? SUN_FROM / light : 1;
    const part = parts[light * kept > SUN_FROM * 1.001 ? 1 : 0];
    part.total += light * kept * angle * direction[1];
    part.pixels.push({ direction, rgb, light, until: part.total });
  });
  const all = parts[0].total + parts[1].total;
  const bright = Math.round(count * Math.min(1 / 2, parts[1].total / all));
  const out = [];
  const sum = [0, 0, 0];
  parts.forEach(({ pixels, total }, i) => {
    const draws = i ? bright : count - bright;
    let next = 0;
    for (const { direction, rgb, light, until } of pixels) {
      let times = 0;
      while (next < draws && until > ((next + 0.5) / draws) * total) { next++; times++; }
      if (!times) continue;
      const weight = rgb.map((v) => (times * v * total) / (draws * light));
      weight.forEach((w, k) => { sum[k] += w; });
      out.push({ direction: new THREE.Vector3(...direction), weight });
    }
  });
  for (const d of out) d.weight = d.weight.map((w, k) => w / sum[k]);
  return out;
}

/** Writes the silhouette of a mesh thrown on the level floor along `ray`: 1 where it stops the light, ½ for glass. */
const silhouette = (opacity) => new THREE.ShaderMaterial({
  uniforms: { ray: { value: new THREE.Vector3() }, floorY: { value: 0 }, reach: { value: 1 }, opacity: { value: opacity } },
  vertexShader: `
    uniform vec3 ray; uniform float floorY; uniform float reach;
    void main() {
      vec4 p = modelMatrix * vec4(position, 1.0);
      vec2 q = p.xz - ray.xz * max(p.y - floorY, 0.0) / ray.y;
      gl_Position = vec4(q / reach, 0.0, 1.0);
    }`,
  fragmentShader: 'uniform float opacity; void main() { gl_FragColor = vec4(opacity); }',
  side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false,
  blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
});

/** The shadow on a level floor: `texture`, the share of the light of each colour that the model hides there. */
export class FloorShadow {
  constructor(renderer) {
    this.renderer = renderer;
    this.one = new THREE.WebGLRenderTarget(MAP_SIZE, MAP_SIZE, { depthBuffer: false, samples: 4 });
    this.all = new THREE.WebGLRenderTarget(MAP_SIZE, MAP_SIZE, { depthBuffer: false, type: THREE.HalfFloatType });
    this.texture = this.all.texture;
    this.camera = new THREE.Camera();
    this.scene = new THREE.Scene();
    this.materials = [silhouette(1), silhouette(0.5)];
    const add = new THREE.ShaderMaterial({
      uniforms: { one: { value: this.one.texture }, weight: { value: new THREE.Vector3() } },
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'varying vec2 vAt; uniform sampler2D one; uniform vec3 weight; void main() { gl_FragColor = vec4(weight * texture2D(one, vAt).r, 1.0); }',
      depthTest: false, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.sum = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), add);
    this.sum.frustumCulled = false;
  }

  /** `meshes` hide the light of `directions` (turned by `turn` radians) from the floor at floorY, up to `reach` from its middle. */
  update(meshes, directions, { turn = 0, floorY, reach }) {
    const { renderer, scene, materials } = this;
    scene.clear();
    for (const mesh of meshes) {
      const glass = mesh.material.transmission > 0 || mesh.material.transparent;
      const shade = new THREE.Mesh(mesh.geometry, materials[glass ? 1 : 0]);
      shade.matrixAutoUpdate = false;
      shade.matrix.copy(mesh.matrixWorld);
      shade.frustumCulled = false;
      scene.add(shade);
    }
    const before = {
      target: renderer.getRenderTarget(), clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(),
      autoClear: renderer.autoClear, shadows: renderer.shadowMap.autoUpdate,
    };
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.all);
    renderer.clear();
    const up = new THREE.Vector3(0, 1, 0);
    for (const { direction, weight } of meshes.length ? directions : []) {
      for (const { uniforms } of materials) {
        uniforms.ray.value.copy(direction).applyAxisAngle(up, turn);
        uniforms.floorY.value = floorY;
        uniforms.reach.value = reach;
      }
      renderer.setRenderTarget(this.one);
      renderer.clear();
      renderer.render(scene, this.camera);
      this.sum.material.uniforms.weight.value.fromArray(weight);
      renderer.setRenderTarget(this.all);
      renderer.render(this.sum, this.camera);
    }
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(before.clear, before.alpha);
    renderer.autoClear = before.autoClear;
    renderer.shadowMap.autoUpdate = before.shadows;
  }
}

/** The ground of a place: nothing but the shadow on it, which darkens the image behind. */
export function groundMesh(shade) {
  const material = new THREE.ShaderMaterial({
    uniforms: { shade },
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // the image behind is already in the colours of the screen, hence the power
    fragmentShader: `
      varying vec2 vAt; uniform sampler2D shade;
      void main() {
        vec3 hidden = texture2D(shade, 0.5 * vAt + 0.5).rgb * (1.0 - smoothstep(0.6, 1.0, length(vAt)));
        gl_FragColor = vec4(pow(max(1.0 - hidden, 0.0), vec3(1.0 / 2.2)), 1.0);
      }`,
    transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), material);
  mesh.name = 'PlaceGround';
  mesh.visible = false;
  return mesh;
}
