/**
 * Procedural 3D plug-in accessories for the construction game (Three.js).
 * Every accessory sits in the socket local frame: +Z points outward along the hole axis,
 * and a dark recessed peg extends along -Z into the piece's hole.
 */

import * as THREE from 'three';

const PEG_MAT = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.2 });

function makeToyMaterial(hex) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(hex),
    roughness: 0.25,
    metalness: 0.04,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
  });
}

function addPeg(group, r) {
  const peg = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r * 0.65, r * 1.4, 14), PEG_MAT);
  peg.rotation.x = Math.PI / 2;
  peg.position.z = -r * 0.5;
  group.add(peg);
}

function buildFin(group, r, mat) {
  // Rounded teardrop flipper/fin extending outward along +Z
  const s = new THREE.Shape();
  s.moveTo(0, -r * 0.5);
  s.quadraticCurveTo(r * 2.1, -r * 0.4, r * 3.8, r * 0.9);
  s.quadraticCurveTo(r * 4.4, r * 1.5, r * 3.5, r * 1.9);
  s.quadraticCurveTo(r * 1.6, r * 1.4, 0, r * 0.55);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: r * 0.35,
    bevelEnabled: true,
    bevelThickness: r * 0.18,
    bevelSize: r * 0.16,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geom.translate(0, 0, -r * 0.175);
  const mesh = new THREE.Mesh(geom, mat);
  // Rotate so shape +X goes along +Z (outward from shell)
  mesh.rotation.y = -Math.PI / 2;
  group.add(mesh);
}

function buildArm(group, r, mat) {
  const len = r * 3.6;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.58, len, 14), mat);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = len * 0.5;
  group.add(shaft);

  // Cute rounded hand/mitten at the tip
  const hand = new THREE.Mesh(new THREE.SphereGeometry(r * 0.72, 16, 12), mat);
  hand.scale.set(1.0, 1.15, 0.85);
  hand.position.set(0, r * 0.1, len + r * 0.3);
  group.add(hand);

  // Small thumb
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(r * 0.32, 10, 8), mat);
  thumb.position.set(r * 0.55, r * 0.35, len + r * 0.25);
  group.add(thumb);
}

function buildFoot(group, r, mat) {
  const ankle = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.58, r * 1.4, 14), mat);
  ankle.rotation.x = Math.PI / 2;
  ankle.position.z = r * 0.65;
  group.add(ankle);

  const sole = new THREE.Mesh(new THREE.SphereGeometry(r * 0.95, 18, 12), mat);
  sole.scale.set(1.0, 1.85, 0.58);
  sole.position.set(0, r * 0.75, r * 1.35);
  group.add(sole);
}

function buildWebbed(group, r, mat) {
  const ankle = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.46, r * 0.52, r * 1.3, 14), mat);
  ankle.rotation.x = Math.PI / 2;
  ankle.position.z = r * 0.6;
  group.add(ankle);

  // Fanned 3-toe webbed foot lying in the XY plane at z = r * 1.25
  const s = new THREE.Shape();
  s.moveTo(-r * 0.45, -r * 0.4);
  s.lineTo(-r * 1.75, r * 1.8);
  s.quadraticCurveTo(-r * 0.9, r * 1.65, -r * 0.15, r * 2.45);
  s.quadraticCurveTo(0, r * 2.6, r * 0.15, r * 2.45);
  s.quadraticCurveTo(r * 0.9, r * 1.65, r * 1.75, r * 1.8);
  s.lineTo(r * 0.45, -r * 0.4);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: r * 0.28,
    bevelEnabled: true,
    bevelThickness: r * 0.14,
    bevelSize: r * 0.12,
    bevelSegments: 2,
    curveSegments: 10,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.z = r * 1.15;
  group.add(mesh);
}

function buildTuft(group, r, mat) {
  // Three stylized fanned plumes sprouting along +Z
  const specs = [
    { tiltX: -0.38, tiltY: 0, h: r * 2.6, rad: r * 0.36 },
    { tiltX: 0.02, tiltY: 0, h: r * 3.5, rad: r * 0.42 },
    { tiltX: 0.42, tiltY: 0, h: r * 2.5, rad: r * 0.35 },
  ];
  for (const sp of specs) {
    const pivot = new THREE.Group();
    pivot.rotation.set(sp.tiltX, sp.tiltY, 0);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(sp.rad, sp.h, 12), mat);
    plume.rotation.x = Math.PI / 2;
    plume.position.z = sp.h * 0.48;
    pivot.add(plume);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(sp.rad * 0.28, 8, 8), mat);
    tip.position.z = sp.h * 0.94;
    pivot.add(tip);
    group.add(pivot);
  }
}

function buildBeak(group, r, mat) {
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 0.85, r * 2.1, 14), mat);
  cone.rotation.x = Math.PI / 2;
  cone.scale.set(1.18, 1, 0.72);
  cone.position.z = r * 1.0;
  group.add(cone);
}

function buildCarrot(group, r, mat) {
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 0.62, r * 3.2, 14), mat);
  cone.rotation.x = Math.PI / 2;
  cone.position.z = r * 1.55;
  group.add(cone);
  const grooveMat = makeToyMaterial('#c2410c');
  for (const frac of [0.3, 0.55, 0.78]) {
    const gr = r * 0.62 * (1 - frac) + r * 0.04;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(gr, r * 0.045, 8, 16), grooveMat);
    ring.position.z = r * 3.1 * frac;
    group.add(ring);
  }
}

function buildHat(group, r, mat) {
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 2.35, r * 2.45, r * 0.28, 28), mat);
  brim.rotation.x = Math.PI / 2;
  brim.position.z = r * 0.14;
  group.add(brim);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.48, r * 1.38, r * 2.15, 28), mat);
  crown.rotation.x = Math.PI / 2;
  crown.position.z = r * 1.3;
  group.add(crown);

  const ribbonMat = makeToyMaterial('#dc2626');
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.44, r * 1.41, r * 0.38, 28), ribbonMat);
  ribbon.rotation.x = Math.PI / 2;
  ribbon.position.z = r * 0.48;
  group.add(ribbon);
}

function buildPetal(group, r, mat) {
  const s = new THREE.Shape();
  s.moveTo(0, -r * 0.15);
  s.bezierCurveTo(-r * 1.55, r * 0.9, -r * 1.75, r * 2.9, 0, r * 3.85);
  s.bezierCurveTo(r * 1.75, r * 2.9, r * 1.55, r * 0.9, 0, -r * 0.15);
  const geom = new THREE.ExtrudeGeometry(s, {
    depth: r * 0.28,
    bevelEnabled: true,
    bevelThickness: r * 0.14,
    bevelSize: r * 0.12,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geom.translate(0, 0, -r * 0.14);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.z = r * 0.22;
  mesh.rotation.x = -0.32;
  group.add(mesh);
}

function buildLeaf(group, r, mat) {
  const s = new THREE.Shape();
  s.moveTo(0, -r * 0.1);
  s.quadraticCurveTo(-r * 1.25, r * 1.35, 0, r * 3.5);
  s.quadraticCurveTo(r * 1.25, r * 1.35, 0, -r * 0.1);
  const geom = new THREE.ExtrudeGeometry(s, {
    depth: r * 0.2,
    bevelEnabled: true,
    bevelThickness: r * 0.1,
    bevelSize: r * 0.08,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geom.translate(0, 0, -r * 0.1);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.z = r * 0.2;
  mesh.rotation.x = -0.45;
  group.add(mesh);
}

function buildTwig(group, r, mat) {
  const len = r * 3.8;
  const main = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.34, len, 10), mat);
  main.rotation.x = Math.PI / 2;
  main.position.z = len * 0.5;
  group.add(main);
  for (const [ax, ay, zFrac, fLen] of [
    [0.55, 0.2, 0.68, r * 1.5],
    [-0.5, -0.15, 0.8, r * 1.25],
    [0.1, 0.55, 0.9, r * 1.05],
  ]) {
    const pivot = new THREE.Group();
    pivot.position.z = len * zFrac;
    pivot.rotation.set(ax, ay, 0);
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.1, r * 0.18, fLen, 8), mat);
    branch.rotation.x = Math.PI / 2;
    branch.position.z = fLen * 0.5;
    pivot.add(branch);
    group.add(pivot);
  }
}

function buildBowtie(group, r, mat) {
  for (const sign of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(r * 0.88, r * 1.55, 12), mat);
    wing.rotation.z = sign * (Math.PI / 2);
    wing.scale.set(0.95, 1, 0.45);
    wing.position.set(sign * r * 0.82, 0, r * 0.42);
    group.add(wing);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 14, 12), mat);
  knot.scale.set(0.9, 1.05, 0.75);
  knot.position.z = r * 0.45;
  group.add(knot);
}

/**
 * Create a Three.js Group for an accessory of `type` scaled to `holeRadius` with `color`.
 * Tags every mesh with `userData.pieceIndex = pieceIndex` for raycast picking.
 */
export function createAccessoryGroup(type, holeRadius, color, pieceIndex) {
  const r = Math.max(0.055, Math.min(holeRadius * 1.05, 0.095));
  const group = new THREE.Group();
  const mat = makeToyMaterial(color);
  addPeg(group, r);

  if (type === 'fin') buildFin(group, r, mat);
  else if (type === 'arm') buildArm(group, r, mat);
  else if (type === 'foot') buildFoot(group, r, mat);
  else if (type === 'webbed') buildWebbed(group, r, mat);
  else if (type === 'tuft') buildTuft(group, r, mat);
  else if (type === 'beak') buildBeak(group, r, mat);
  else if (type === 'carrot') buildCarrot(group, r, mat);
  else if (type === 'hat') buildHat(group, r, mat);
  else if (type === 'petal') buildPetal(group, r, mat);
  else if (type === 'leaf') buildLeaf(group, r, mat);
  else if (type === 'twig') buildTwig(group, r, mat);
  else if (type === 'bowtie') buildBowtie(group, r, mat);

  group.traverse((obj) => {
    if (obj.isMesh) obj.userData.pieceIndex = pieceIndex;
  });
  return { group, mat };
}

export function disposeAccessoryGroup(group) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj.isMesh) {
      obj.geometry?.dispose();
      if (obj.material && obj.material !== PEG_MAT) obj.material.dispose();
    }
  });
}
