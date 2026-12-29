// The dropped visitor: a 1.9 m scale figure in hi-vis and a hard hat, plus the
// amber ground marker that makes the drop visible from the air.

import * as THREE from 'three';

export const EYE_HEIGHT = 1.72;

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.05, ...extra });
}

function piece(parent, geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

export function createPerson() {
  const g = new THREE.Group();
  g.name = 'dropped-person';

  const navy = mat('#202c3a');
  const navyDark = mat('#151d27');
  const hivis = mat('#ff7a1c', { emissive: '#5a2604', emissiveIntensity: 0.35 });
  const stripe = mat('#e9edf0', { metalness: 0.55, roughness: 0.3, emissive: '#9aa4ab', emissiveIntensity: 0.25 });
  const skin = mat('#d9a27d');
  const white = mat('#f1eee4', { roughness: 0.45 });
  const dark = mat('#2e363f');
  const glassMat = mat('#1b2c39', { metalness: 0.6, roughness: 0.2 });

  // Boots and legs.
  for (const s of [1, -1]) {
    piece(g, new THREE.BoxGeometry(0.2, 0.15, 0.33), navyDark, s * 0.12, 0.075, -0.04);
    piece(g, new THREE.BoxGeometry(0.18, 0.8, 0.22), navy, s * 0.12, 0.55, 0);
    piece(g, new THREE.BoxGeometry(0.2, 0.09, 0.24), mat('#b9c0c4', { metalness: 0.4, roughness: 0.4 }), s * 0.12, 0.3, 0);
  }
  piece(g, new THREE.BoxGeometry(0.43, 0.24, 0.27), navyDark, 0, 0.99, 0);

  // Torso, reflective bands and tool belt.
  piece(g, new THREE.BoxGeometry(0.52, 0.6, 0.3), hivis, 0, 1.4, 0);
  for (const y of [1.21, 1.5]) {
    piece(g, new THREE.BoxGeometry(0.54, 0.075, 0.32), stripe, 0, y, 0);
  }
  for (const s of [1, -1]) {
    piece(g, new THREE.BoxGeometry(0.07, 0.52, 0.322), stripe, s * 0.17, 1.38, 0);
  }
  piece(g, new THREE.BoxGeometry(0.55, 0.1, 0.33), dark, 0, 1.1, 0);
  piece(g, new THREE.BoxGeometry(0.11, 0.16, 0.12), dark, 0.2, 1.08, -0.17);
  piece(g, new THREE.BoxGeometry(0.16, 0.1, 0.035), white, -0.12, 1.54, -0.163);
  piece(g, new THREE.BoxGeometry(0.05, 0.05, 0.04), mat('#1f7f96', { metalness: 0.3, roughness: 0.3 }), -0.12, 1.54, -0.185);

  // Arms, slightly out from the body so the silhouette reads from the air.
  for (const s of [1, -1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.32, 1.64, 0);
    arm.rotation.z = s * -0.1;
    piece(arm, new THREE.BoxGeometry(0.16, 0.34, 0.18), hivis, 0, -0.17, 0);
    piece(arm, new THREE.BoxGeometry(0.16, 0.055, 0.185), stripe, 0, -0.3, 0);
    piece(arm, new THREE.BoxGeometry(0.145, 0.3, 0.165), navy, 0, -0.49, 0);
    piece(arm, new THREE.BoxGeometry(0.12, 0.13, 0.13), skin, 0, -0.69, 0);
    g.add(arm);
  }

  // Neck, head, hard hat.
  piece(g, new THREE.CylinderGeometry(0.065, 0.07, 0.09, 12), skin, 0, 1.75, 0);
  piece(g, new THREE.SphereGeometry(0.118, 20, 14), skin, 0, 1.86, 0);
  piece(g, new THREE.BoxGeometry(0.05, 0.05, 0.04), skin, 0, 1.84, -0.12);
  piece(g, new THREE.CylinderGeometry(0.185, 0.195, 0.035, 24), white, 0, 1.955, -0.01);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), white);
  dome.position.set(0, 1.965, 0.01);
  dome.scale.set(1, 0.92, 1.08);
  dome.castShadow = true;
  g.add(dome);
  piece(g, new THREE.BoxGeometry(0.035, 0.02, 0.24), mat('#d9d5c8'), 0, 2.085, 0.01);

  // Small backpack with a status strip.
  piece(g, new THREE.BoxGeometry(0.36, 0.42, 0.19), dark, 0, 1.4, 0.24);
  piece(g, new THREE.BoxGeometry(0.2, 0.05, 0.03), mat('#54d8f0', { emissive: '#1d8ca6', emissiveIntensity: 0.8 }), 0, 1.5, 0.345);
  piece(g, new THREE.BoxGeometry(0.27, 0.05, 0.2), dark, 0, 1.62, 0.22);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function createDropMarker() {
  const g = new THREE.Group();
  g.name = 'drop-marker';

  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffb24a', transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.04, 56), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  g.add(ring);

  const haloMat = new THREE.MeshBasicMaterial({ color: '#ffb24a', transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.38, 56), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.045;
  g.add(halo);

  const beamMat = new THREE.MeshBasicMaterial({ color: '#ffb24a', transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 11, 8, 1, true), beamMat);
  beam.position.y = 5.55;
  g.add(beam);

  g.userData = { ring, halo, ringMat, haloMat, beamMat };
  return g;
}
