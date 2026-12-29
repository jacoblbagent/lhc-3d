// Landscape, the circular cutaway trench, roads, sky and scattered trees.
// Everything outside the trench is procedural; the trench exposes the 100 m
// deep tunnel level at true depth.

import * as THREE from 'three';
import {
  RING_R, TRENCH_HALF, TAU, EXPERIMENTS, ACCESS_POINTS, SPS, PS, PSB,
  FLOOR_Y, SERVICE_Y, HALL_FLOOR_Y, SERVICE_HALF, HALL_HALF_X, HALL_HALF_Z, RAMP_HALF, RAMP_END,
} from './config.js';
import {
  TEX, clamp, lerp, smoothstep, fbm, hash2, mulberry32, worldToLocal, frameAt, localToWorld,
} from './utils.js';

export const SUN_DIR = new THREE.Vector3(-0.40, 0.64, -0.36).normalize();
export const PAD_Y = 0.18;
export const PAD_INNER = 205;
export const PAD_OUTER = 365;
export const PAD_HALF_T = 62;
const R_IN = RING_R - TRENCH_HALF;
const R_OUT = RING_R + TRENCH_HALF;

// --- Heights ---------------------------------------------------------------

export function innerHeight(x, z) {
  const r = Math.hypot(x, z);
  const roll =
    2.0 * Math.sin(x * 0.0015 + 0.7) * Math.cos(z * 0.0012 - 0.4) +
    1.1 * Math.sin(x * 0.0037 + z * 0.0031) +
    0.55 * Math.sin(x * 0.009 - z * 0.007 + 1.4) + 2.2;
  const fadeRim = 1 - smoothstep(r, 3520, R_IN - 20);
  return roll * fadeRim * (0.72 + 0.28 * fbm(x * 0.0021 + 3.1, z * 0.0021 - 1.7, 3));
}

export function outerHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r <= R_OUT) return 0;
  const t = smoothstep(r, R_OUT + 520, R_OUT + 5900);
  if (t <= 0) return 0;
  const n = fbm(x * 0.00052 + 11.3, z * 0.00052 - 4.1, 5);
  const ridges = 0.55 + 0.45 * Math.sin((x * 0.00042 - z * 0.00037) + n * 5.2);
  return Math.pow(t, 1.15) * (28 + 385 * n + 150 * ridges * t);
}

export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  return r > RING_R ? outerHeight(x, z) : innerHeight(x, z);
}

export function padAt(x, z) {
  // Returns true inside any surface compound pad.
  const r = Math.hypot(x, z);
  if (r < RING_R + PAD_INNER || r > RING_R + PAD_OUTER) return false;
  const dx = x, dz = z;
  for (const a of ACCESS_POINTS) {
    const T = [-Math.sin(a.angle), Math.cos(a.angle)];
    const Z = [-Math.cos(a.angle), -Math.sin(a.angle)];
    const px = dx - RING_R * Math.cos(a.angle), pz = dz - RING_R * Math.sin(a.angle);
    const lx = T[0] * px + T[1] * pz;
    const lz = Z[0] * px + Z[1] * pz;
    const isExp = [1, 2, 5, 8].includes(a.point);
    const halfT = isExp ? PAD_HALF_T : 34;
    const r0 = PAD_INNER, r1 = isExp ? PAD_OUTER : PAD_INNER + 105;
    if (Math.abs(lx) < halfT && -lz > r0 && -lz < r1) return true;
  }
  return false;
}

export function inHallFootprint(x, z, pad = 1.5) {
  for (const exp of EXPERIMENTS) {
    const l = worldToLocal(exp.angle, x, z);
    if (Math.abs(l.x) < HALL_HALF_X + pad && Math.abs(l.z) < HALL_HALF_Z + pad) return exp;
  }
  return null;
}

// Returns the hall floor or access ramp height at (x, z), or null if outside.
export function hallGroundAt(x, z) {
  for (const exp of EXPERIMENTS) {
    const l = worldToLocal(exp.angle, x, z);
    if (Math.abs(l.x) < HALL_HALF_X - 0.75 && l.z > -HALL_HALF_Z + 0.75 && l.z < HALL_HALF_Z - 0.3) {
      return HALL_FLOOR_Y;
    }
    if (Math.abs(l.x) < RAMP_HALF && l.z >= HALL_HALF_Z - 0.3 && l.z <= RAMP_END) {
      const t = (l.z - (HALL_HALF_Z - 0.3)) / (RAMP_END - (HALL_HALF_Z - 0.3));
      return lerp(HALL_FLOOR_Y, SERVICE_Y, t);
    }
  }
  return null;
}

// Height a person stands on: terrain, surface pad, trench gravel, service apron,
// hall floor or the ramp down into a hall.
export function groundHeightAt(x, z) {
  const r = Math.hypot(x, z);
  if (r > R_IN && r < R_OUT) {
    const hg = hallGroundAt(x, z);
    if (hg !== null) return hg;
    if (Math.abs(r - RING_R) < SERVICE_HALF) return SERVICE_Y;
    return FLOOR_Y + 0.03;
  }
  if (padAt(x, z)) return PAD_Y;
  return heightAt(x, z);
}

// --- Geometry helpers -------------------------------------------------------

export function ringRibbonGeometry(radius, width, segments, tileMeters) {
  const pos = [], uv = [], idx = [];
  const r0 = radius - width / 2, r1 = radius + width / 2;
  const uMax = (TAU * radius) / tileMeters;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * TAU;
    const c = Math.cos(a), s = Math.sin(a);
    const u = (i / segments) * uMax;
    pos.push(c * r0, 0, s * r0, c * r1, 0, s * r1);
    uv.push(u, 0, u, 1);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function stripRibbonGeometry(points, width, tileMeters) {
  // points: array of [x, y, z] centre line samples.
  const pos = [], uv = [], idx = [];
  let dist = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const pn = points[Math.max(0, i - 1)], pp = points[Math.min(points.length - 1, i + 1)];
    let tx = pp[0] - pn[0], tz = pp[2] - pn[2];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    const nx = -tz, nz = tx;
    if (i > 0) dist += Math.hypot(p[0] - points[i - 1][0], p[2] - points[i - 1][2]);
    pos.push(p[0] - nx * width / 2, p[1], p[2] - nz * width / 2, p[0] + nx * width / 2, p[1], p[2] + nz * width / 2);
    uv.push(dist / tileMeters, 0, dist / tileMeters, 1);
  }
  for (let i = 0; i < points.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function radialPoints(angle, offset, r0, r1, count, yFn) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const r = lerp(RING_R + r0, RING_R + r1, i / count);
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    pts.push([x, yFn(x, z, r), z]);
  }
  return pts;
}

function polarTerrain(r0, r1, radialSegs, angSegs, heightFn, colorFn, radialPow = 1) {
  const cols = angSegs + 1;
  const rows = radialSegs + 1;
  const pos = new Float32Array(cols * rows * 3);
  const uv = new Float32Array(cols * rows * 2);
  const col = new Float32Array(cols * rows * 3);
  const c = new THREE.Color();
  let p = 0, u = 0, cc = 0;
  for (let j = 0; j < rows; j++) {
    const t = Math.pow(j / radialSegs, radialPow);
    const r = lerp(r0, r1, t);
    for (let i = 0; i < cols; i++) {
      const a = (i / angSegs) * TAU;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = heightFn(x, z);
      pos[p++] = x; pos[p++] = h; pos[p++] = z;
      uv[u++] = x / 26; uv[u++] = z / 26;
      colorFn(c, x, z, h, r, a);
      col[cc++] = c.r; col[cc++] = c.g; col[cc++] = c.b;
    }
  }
  const idx = new Uint32Array(radialSegs * angSegs * 6);
  let q = 0;
  for (let j = 0; j < radialSegs; j++) {
    for (let i = 0; i < angSegs; i++) {
      const a = j * cols + i, b = a + 1, c2 = a + cols, d = c2 + 1;
      idx[q++] = a; idx[q++] = b; idx[q++] = c2;
      idx[q++] = b; idx[q++] = d; idx[q++] = c2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

// --- Build ------------------------------------------------------------------

export function buildTerrain(scene) {
  const group = new THREE.Group();
  group.name = 'terrain';
  const pickables = [];
  const rand = mulberry32(20260704);

  const grassA = new THREE.Color('#789756');
  const grassB = new THREE.Color('#a5b274');
  const forest = new THREE.Color('#3c5c3c');
  const rock = new THREE.Color('#8b8276');
  const snow = new THREE.Color('#f0f2f3');
  const alpine = new THREE.Color('#b2a575');
  const fieldA = new THREE.Color('#98aa66');
  const fieldB = new THREE.Color('#b5a873');
  const fieldC = new THREE.Color('#cdc08a');
  const fieldD = new THREE.Color('#5f7d50');

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true, map: TEX.grass, roughness: 1, metalness: 0,
  });

  // Soft organic farmland bands on the valley floor, forest on the slopes.
  const farmColors = (c, x, z, amount) => {
    const f = fbm(x * 0.00095 + 31.4, z * 0.00095 - 12.2, 3);
    c.lerp(fieldD, smoothstep(f, 0.39, 0.455) * amount * 0.8);
    c.lerp(fieldB, smoothstep(f, 0.49, 0.555) * amount * 0.85);
    c.lerp(fieldC, smoothstep(f, 0.60, 0.665) * amount * 0.7);
    c.lerp(fieldA, smoothstep(f, 0.72, 0.795) * amount * 0.55);
  };

  // Outer landscape, from the trench rim out to the far hills.
  const outerGeo = polarTerrain(R_OUT + 0.4, 12500, 58, 460, outerHeight, (c, x, z, h) => {
    const n = fbm(x * 0.0017 + 5.2, z * 0.0017 - 2.4, 4);
    c.copy(grassA).lerp(grassB, clamp(n * 1.25 - 0.1, 0, 1));
    if (h < 90) farmColors(c, x, z, (1 - smoothstep(h, 35, 85)) * 0.9);
    if (n < 0.43) c.lerp(forest, (0.43 - n) * 2.4);
    c.lerp(alpine, smoothstep(h, 35, 115) * 0.85);
    c.lerp(rock, smoothstep(h, 95, 210) * 0.9);
    c.lerp(snow, smoothstep(h, 250, 370));
    const v = 0.92 + 0.16 * fbm(x * 0.012, z * 0.012, 2);
    c.multiplyScalar(v);
  }, 1.18);
  const outer = new THREE.Mesh(outerGeo, terrainMat);
  outer.receiveShadow = true;
  outer.name = 'outerTerrain';
  group.add(outer);
  pickables.push(outer);

  // Inner plain inside the ring.
  const innerGeo = polarTerrain(0.8, R_IN - 0.4, 50, 260, innerHeight, (c, x, z, h) => {
    const n = fbm(x * 0.0022 - 7.3, z * 0.0022 + 1.9, 4);
    c.copy(grassA).lerp(grassB, clamp(n * 1.3 - 0.05, 0, 1));
    const f = fbm(x * 0.0016 - 21.3, z * 0.0016 + 9.8, 3);
    c.lerp(fieldB, smoothstep(f, 0.48, 0.56) * 0.62);
    c.lerp(fieldC, smoothstep(f, 0.64, 0.72) * 0.48);
    c.lerp(fieldD, smoothstep(f, 0.33, 0.4) * 0.35);
    if (n < 0.4) c.lerp(forest, (0.4 - n) * 2.4);
    c.lerp(alpine, smoothstep(h, 3.2, 9) * 0.25);
    const v = 0.92 + 0.18 * fbm(x * 0.014, z * 0.014, 2);
    c.multiplyScalar(v);
  }, 1.05);
  const inner = new THREE.Mesh(innerGeo, terrainMat);
  inner.receiveShadow = true;
  inner.name = 'innerTerrain';
  group.add(inner);
  pickables.push(inner);

  // Trench floor: gravel base laid out in world-sized tiles.
  const gravelTex = TEX.gravel.clone();
  gravelTex.needsUpdate = true;
  gravelTex.wrapS = gravelTex.wrapT = THREE.RepeatWrapping;
  gravelTex.repeat.set(1, 12);
  gravelTex.anisotropy = 16;
  const floorGeo = ringRibbonGeometry(RING_R, TRENCH_HALF * 2 - 1, 560, 20);
  const floorMat = new THREE.MeshStandardMaterial({ map: gravelTex, color: '#7c756c', roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = FLOOR_Y;
  floor.receiveShadow = true;
  floor.name = 'trenchFloor';
  group.add(floor);
  pickables.push(floor);

  // Concrete service apron either side of the beamline.
  const serviceTex = TEX.service.clone();
  serviceTex.needsUpdate = true;
  serviceTex.wrapS = THREE.RepeatWrapping;
  serviceTex.wrapT = THREE.RepeatWrapping;
  serviceTex.repeat.set(1, 2);
  serviceTex.anisotropy = 16;
  const service = new THREE.Mesh(
    ringRibbonGeometry(RING_R, SERVICE_HALF * 2, 560, 20),
    new THREE.MeshStandardMaterial({ map: serviceTex, color: '#807d77', roughness: 0.94, metalness: 0, side: THREE.DoubleSide })
  );
  service.position.y = SERVICE_Y;
  service.receiveShadow = true;
  service.name = 'serviceApron';
  group.add(service);
  pickables.push(service);

  // Beamline light ribbon: the two beam paths drawn as a luminous track on the
  // trench floor. It stops at each detector hall so it never cuts through the
  // cavern, and gives the cutaway a clear blue ring in the distance.
  const ribbonY = SERVICE_Y + 0.055;
  const expAngles = EXPERIMENTS.map((e) => e.angle).sort((a, b) => a - b);
  const gapAngle = (HALL_HALF_X + 3) / RING_R;
  const ribbonArcs = expAngles.map((a, i) => {
    const next = i + 1 < expAngles.length ? expAngles[i + 1] : expAngles[0] + TAU;
    return [a + gapAngle, next - gapAngle];
  });
  const ribbon = (halfWidth, color, opacity) => {
    for (const [a0, a1] of ribbonArcs) {
      const segs = Math.max(8, Math.round((440 * (a1 - a0)) / TAU));
      const g = new THREE.RingGeometry(RING_R - halfWidth, RING_R + halfWidth, segs, 1, -a1, a1 - a0);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
      }));
      m.position.y = ribbonY;
      m.renderOrder = 3;
      group.add(m);
    }
  };
  ribbon(26, '#1f8fc4', 0.16);
  ribbon(9, '#3fc3ee', 0.42);
  ribbon(4.6, '#54d8ff', 0.9);
  ribbon(1.5, '#e2f9ff', 1.0);

  // Trench walls: displaced cylinders with banded rock texture.
  function trenchWall(radius, inward) {
    const h = 100; // LHC depth in metres
    const radialSegs = 320, heightSegs = 26;
    const geo = new THREE.CylinderGeometry(radius, radius, h, radialSegs, heightSegs, true);
    const pa = geo.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const a = Math.atan2(z, x);
      const worldY = y - h / 2;
      const fade = 1 - smoothstep(Math.abs(y), h / 2 - 3, h / 2);
      const off = (fbm(a * 6.3 + radius * 0.001, worldY * 0.036 + 4.4, 4) - 0.5) * 3.2 * fade;
      const r = Math.hypot(x, z);
      const k = (r + off) / r;
      pa.setX(i, x * k);
      pa.setZ(i, z * k);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      map: TEX.rock, color: '#9d8d7a', roughness: 1, metalness: 0,
      side: inward ? THREE.BackSide : THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = -h / 2;
    mesh.receiveShadow = true;
    return mesh;
  }
  const wallOuter = trenchWall(R_OUT, true);
  wallOuter.name = 'trenchWallOuter';
  const wallInner = trenchWall(R_IN, false);
  wallInner.name = 'trenchWallInner';
  group.add(wallOuter, wallInner);

  // Excavation benches breaking up the wall faces.
  const ledgeMat = new THREE.MeshStandardMaterial({ color: '#6f6355', roughness: 1, metalness: 0, side: THREE.DoubleSide });
  for (const y of [-24, -49, -74]) {
    const g1 = new THREE.RingGeometry(R_OUT - 8.5, R_OUT + 2.5, 288, 1);
    g1.rotateX(-Math.PI / 2);
    const l1 = new THREE.Mesh(g1, ledgeMat);
    l1.position.y = y; l1.receiveShadow = true; group.add(l1);
    const g2 = new THREE.RingGeometry(R_IN - 2.5, R_IN + 8.5, 288, 1);
    g2.rotateX(-Math.PI / 2);
    const l2 = new THREE.Mesh(g2, ledgeMat);
    l2.position.y = y; l2.receiveShadow = true; group.add(l2);
  }

  // Safety edge barrier around both rims.
  const rimMat = new THREE.MeshStandardMaterial({ color: '#e2a23e', roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide, emissive: '#3b2206', emissiveIntensity: 0.25 });
  for (const rad of [R_IN - 0.5, R_OUT + 0.5]) {
    const g = new THREE.CylinderGeometry(rad, rad, 1.15, 320, 1, true);
    const m = new THREE.Mesh(g, rimMat);
    m.position.y = 0.58;
    group.add(m);
  }

  // --- Surface roads --------------------------------------------------------
  const roadMat = new THREE.MeshStandardMaterial({ map: TEX.road, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  const ringRoad = new THREE.Mesh(ringRibbonGeometry(RING_R + 168, 13, 360, 18), roadMat);
  ringRoad.position.y = 0.06;
  ringRoad.receiveShadow = true;
  group.add(ringRoad);

  for (const a of ACCESS_POINTS) {
    const pts = radialPoints(a.angle, 0, 172, 388, 16, (x, z) => 0.075);
    const access = new THREE.Mesh(stripRibbonGeometry(pts, 9, 18), roadMat);
    access.receiveShadow = true;
    group.add(access);
  }

  // Service spur along the trench floor to each access point (visual only).
  const spurMat = new THREE.MeshStandardMaterial({ color: '#b6b2a8', roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  for (const a of ACCESS_POINTS) {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const rr = lerp(RING_R + SERVICE_HALF - 1, RING_R + TRENCH_HALF - 5, i / 6);
      pts.push([Math.cos(a.angle) * rr, SERVICE_Y + 0.012, Math.sin(a.angle) * rr]);
    }
    group.add(new THREE.Mesh(stripRibbonGeometry(pts, 12, 12), spurMat));
  }

  // --- Trees ----------------------------------------------------------------
  buildTrees(group, rand);

  // --- Sky ------------------------------------------------------------------
  const sky = buildSky();
  scene.add(sky);
  scene.background = new THREE.Color('#cfd8df');
  scene.fog = new THREE.FogExp2('#cfd9df', 0.000033);

  scene.add(group);
  return { group, pickables, sky, outer, inner, floor, service };
}

function buildTrees(group, rand) {
  const conifers = [], leafy = [], trunks = [];
  const place = (x, z, big = false) => {
    const y = heightAt(x, z);
    const conifer = rand() > 0.36;
    const h = conifer ? (big ? 10 : 7 + rand() * 6) : (big ? 8 : 5.5 + rand() * 4.5);
    const w = conifer ? 0.9 + rand() * 0.5 : 1.5 + rand() * 0.9;
    const yaw = rand() * TAU;
    const tint = 0.72 + rand() * 0.38;
    if (conifer) {
      conifers.push({ x, y, z, h, w, yaw, tint });
    } else {
      leafy.push({ x, y, z, h, w, yaw, tint });
    }
    trunks.push({ x, y, z, h: h * 0.32, w: 0.14 + h * 0.012 });
  };

  // Outer slopes and foothills.
  let made = 0, tries = 0;
  while (made < 1250 && tries < 9000) {
    tries++;
    const a = rand() * TAU;
    const r = R_OUT + 190 + Math.pow(rand(), 0.92) * 7700;
    if (r > R_OUT + 230 && r < R_OUT + 900) {
      let blocked = false;
      for (const ap of ACCESS_POINTS) {
        const l = worldToLocal(ap.angle, Math.cos(a) * r, Math.sin(a) * r);
        if (Math.abs(l.x) < PAD_HALF_T + 22 && -l.z > PAD_INNER - 22 && -l.z < PAD_OUTER + 40) { blocked = true; break; }
        if (Math.abs(l.x) < 16 && -l.z > 140) { blocked = true; break; }
      }
      if (blocked) continue;
    }
    // Clustered woodland: accept more often where fbm is high.
    const density = fbm(Math.cos(a) * r * 0.0011 + 8.2, Math.sin(a) * r * 0.0011 - 3.9, 3);
    if (density < 0.42 + rand() * 0.22) continue;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    place(x, z, r > R_OUT + 3000);
    made++;
  }

  // Inner plain, keeping the injector complex and compounds clear.
  made = 0; tries = 0;
  while (made < 520 && tries < 6000) {
    tries++;
    const a = rand() * TAU;
    const r = 260 + Math.sqrt(rand()) * (R_IN - 620);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const dSPS = Math.hypot(x - SPS.x, z - SPS.z);
    if (Math.abs(dSPS - SPS.r) < 95) continue;
    if (dSPS < 180) continue;
    if (Math.hypot(x - PS.x, z - PS.z) < PS.r + 34) continue;
    // Keep clearings near the central campus and transfer lines.
    if (Math.hypot(x - 180, z + 40) < 190) continue;
    const line = (ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    };
    if (line(SPS.x, SPS.z, PS.x, PS.z) < 26) continue;
    const density = fbm(x * 0.0019 - 2.6, z * 0.0019 + 6.4, 3);
    if (density < 0.4 + rand() * 0.22) continue;
    place(x, z, false);
    made++;
  }

  // Instanced meshes: conifer crown, leafy crown, trunks.
  const dummy = new THREE.Object3D();
  const cMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, flatShading: true });
  const conGeo = new THREE.ConeGeometry(1, 2.6, 6);
  conGeo.translate(0, 1.3, 0);
  const conMesh = new THREE.InstancedMesh(conGeo, cMat, conifers.length);
  const cA = new THREE.Color('#2f5a3d'), cB = new THREE.Color('#557a46');
  conifers.forEach((t, i) => {
    dummy.position.set(t.x, t.y + t.h * 0.25, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(t.w, t.h * 0.42, t.w);
    dummy.updateMatrix();
    conMesh.setMatrixAt(i, dummy.matrix);
    conMesh.setColorAt(i, cA.clone().lerp(cB, rand()).multiplyScalar(t.tint));
  });
  conMesh.castShadow = false; conMesh.receiveShadow = false;
  conMesh.name = 'conifers';
  group.add(conMesh);

  const leafGeo = new THREE.IcosahedronGeometry(1, 1);
  leafGeo.scale(1, 0.95, 1);
  const leafMesh = new THREE.InstancedMesh(leafGeo, cMat, leafy.length);
  const lA = new THREE.Color('#567f44'), lB = new THREE.Color('#8aa45a');
  leafy.forEach((t, i) => {
    dummy.position.set(t.x, t.y + t.h * 0.42, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(t.w * 0.85, t.h * 0.42, t.w * 0.85);
    dummy.updateMatrix();
    leafMesh.setMatrixAt(i, dummy.matrix);
    leafMesh.setColorAt(i, lA.clone().lerp(lB, rand()).multiplyScalar(t.tint));
  });
  leafMesh.castShadow = false; leafMesh.receiveShadow = false;
  leafMesh.name = 'leafyTrees';
  group.add(leafMesh);

  const trunkGeo = new THREE.CylinderGeometry(0.7, 1, 1, 5);
  trunkGeo.translate(0, 0.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5a4634', roughness: 1 });
  const trunksMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, trunks.length);
  trunks.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(t.w, t.h, t.w);
    dummy.updateMatrix();
    trunksMesh.setMatrixAt(i, dummy.matrix);
  });
  trunksMesh.castShadow = false;
  group.add(trunksMesh);

  for (const m of [conMesh, leafMesh, trunksMesh]) m.frustumCulled = false;
}

function buildSky() {
  const uniforms = {
    uSunDir: { value: SUN_DIR.clone() },
    uZenith: { value: new THREE.Color('#2d5f96') },
    uHorizon: { value: new THREE.Color('#ece5d7') },
    uHaze: { value: new THREE.Color('#f7ead6') },
    uGround: { value: new THREE.Color('#c9c1b1') },
    uSun: { value: new THREE.Color('#fff3d2') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPosition = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir, uZenith, uHorizon, uHaze, uGround, uSun;
      varying vec3 vWorldPosition;
      void main() {
        vec3 dir = normalize(vWorldPosition - cameraPosition);
        float h = dir.y;
        vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.52));
        if (h < 0.0) col = mix(uHorizon, uGround, clamp(-h * 5.0, 0.0, 1.0));
        float sd = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSun * (pow(sd, 1100.0) * 2.4 + pow(sd, 24.0) * 0.20 + pow(sd, 4.0) * 0.05);
        float haze = exp(-abs(h) * 9.0);
        col = mix(col, uHaze, haze * 0.42);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(19000, 40, 20), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'sky';
  return mesh;
}
