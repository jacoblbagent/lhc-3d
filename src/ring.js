// The LHC ring itself: tunnel envelope, beam pipes, superconducting magnets,
// the schematic injector chain, and the surface compounds at all eight points.

import * as THREE from 'three';
import {
  RING_R, TAU, EXPERIMENTS, ACCESS_POINTS, TUNNEL_R, TUNNEL_Y, SERVICE_Y,
  SPS, PS, PSB,
} from './config.js';
import {
  TEX, lerp, canvasTexture, ringPos, localToWorld,
} from './utils.js';
import { heightAt, PAD_Y, PAD_INNER, PAD_OUTER, PAD_HALF_T } from './terrain.js';

const OCT = Math.PI / 4;
const ARC_MARGIN = 4.6 * Math.PI / 180;

function std(color, metalness = 0.2, roughness = 0.6, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

// ---------------------------------------------------------------------------
// Tunnel and magnets
// ---------------------------------------------------------------------------

function buildTunnel(group) {
  const tunnel = new THREE.Group();
  tunnel.name = 'lhcTunnel';

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#63c9ea', roughness: 0.1, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1,
    transparent: true, opacity: 0.30, depthWrite: false, side: THREE.DoubleSide,
    emissive: '#0c3a4b', emissiveIntensity: 0.55,
  });
  const tubeGeo = new THREE.TorusGeometry(RING_R, TUNNEL_R, 12, 960);
  tubeGeo.rotateX(Math.PI / 2);
  const tube = new THREE.Mesh(tubeGeo, glassMat);
  tube.position.y = TUNNEL_Y;
  tube.renderOrder = 8;
  tube.name = 'tunnelEnvelope';
  tunnel.add(tube);

  // A faint inner glow tube gives the glass some body without blocking the magnets.
  const glowMat = new THREE.MeshBasicMaterial({
    color: '#3fb4dc', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.BackSide, toneMapped: false,
  });
  const glow = new THREE.Mesh(new THREE.TorusGeometry(RING_R, TUNNEL_R - 0.06, 8, 480), glowMat);
  glow.geometry.rotateX(Math.PI / 2);
  glow.position.y = TUNNEL_Y;
  glow.renderOrder = 7;
  tunnel.add(glow);

  // Two counter-rotating beam pipes, separated horizontally.
  const beamGeoA = new THREE.TorusGeometry(RING_R + 0.25, 0.075, 5, 720);
  beamGeoA.rotateX(Math.PI / 2);
  const beamA = new THREE.Mesh(beamGeoA, new THREE.MeshBasicMaterial({ color: '#7fe6ff', toneMapped: false, transparent: true, opacity: 0.95 }));
  beamA.position.y = TUNNEL_Y;
  const beamGeoB = new THREE.TorusGeometry(RING_R - 0.25, 0.075, 5, 720);
  beamGeoB.rotateX(Math.PI / 2);
  const beamB = new THREE.Mesh(beamGeoB, new THREE.MeshBasicMaterial({ color: '#ffb14d', toneMapped: false, transparent: true, opacity: 0.95 }));
  beamB.position.y = TUNNEL_Y;
  tunnel.add(beamA, beamB);

  // Structural ribs around the tunnel envelope.
  const RIB_COUNT = 444;
  const ribGeo = new THREE.TorusGeometry(TUNNEL_R + 0.13, 0.105, 5, 16);
  const ribMat = std('#cdd6dc', 0.65, 0.35, { emissive: '#1d2a33', emissiveIntensity: 0.4 });
  const ribs = new THREE.InstancedMesh(ribGeo, ribMat, RIB_COUNT);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < RIB_COUNT; i++) {
    const a = (i / RIB_COUNT) * TAU;
    dummy.position.copy(ringPos(a, RING_R, TUNNEL_Y));
    dummy.rotation.set(0, -a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ribs.setMatrixAt(i, dummy.matrix);
  }
  ribs.instanceMatrix.needsUpdate = true;
  tunnel.add(ribs);

  // Cradles and base slabs resting on the trench floor.
  const SUPPORT_COUNT = 444;
  const cradleGeo = new THREE.BoxGeometry(5.6, 1.15, 2.7);
  const cradleMat = std('#7d7c76', 0.05, 0.95);
  const cradles = new THREE.InstancedMesh(cradleGeo, cradleMat, SUPPORT_COUNT);
  const slabGeo = new THREE.BoxGeometry(8.4, 0.16, 4.6);
  const slabs = new THREE.InstancedMesh(slabGeo, std('#6d6c68', 0.05, 1), SUPPORT_COUNT);
  for (let i = 0; i < SUPPORT_COUNT; i++) {
    const a = (i / SUPPORT_COUNT) * TAU;
    dummy.position.copy(ringPos(a, RING_R, -99.42));
    dummy.rotation.set(0, -a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cradles.setMatrixAt(i, dummy.matrix);
    dummy.position.copy(ringPos(a, RING_R, SERVICE_Y + 0.08));
    dummy.updateMatrix();
    slabs.setMatrixAt(i, dummy.matrix);
  }
  cradles.instanceMatrix.needsUpdate = true;
  slabs.instanceMatrix.needsUpdate = true;
  tunnel.add(cradles, slabs);

  // Warm service lights inside the tube.
  const lightCount = 534;
  const lightGeo = new THREE.BoxGeometry(0.22, 0.07, 0.85);
  const lightMat = new THREE.MeshBasicMaterial({ color: '#ffd391', toneMapped: false });
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, lightCount);
  for (let i = 0; i < lightCount; i++) {
    const a = (i / lightCount) * TAU;
    dummy.position.copy(ringPos(a, RING_R, TUNNEL_Y + TUNNEL_R - 0.22));
    dummy.rotation.set(0, -a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lights.setMatrixAt(i, dummy.matrix);
  }
  lights.instanceMatrix.needsUpdate = true;
  tunnel.add(lights);

  // Main dipoles (1,232) and quadrupoles (392), laid out on the eight arcs.
  const DIP_PER_OCT = 154, QUAD_PER_OCT = 49;
  const BODY_LEN = 14.2, CAP_LEN = 0.36, DIP_LEN = BODY_LEN + 2 * CAP_LEN, QUAD_LEN = 5.8;
  const dipGeo = new THREE.BoxGeometry(0.84, 0.92, BODY_LEN);
  const dipMat = std('#6c7f90', 0.85, 0.32, { emissive: '#16222e', emissiveIntensity: 0.45 });
  const capGeo = new THREE.BoxGeometry(0.98, 1.06, CAP_LEN);
  const capMat = std('#e3953e', 0.65, 0.4, { emissive: '#432509', emissiveIntensity: 0.5 });
  const quadGeo = new THREE.BoxGeometry(0.72, 0.82, QUAD_LEN);
  const quadMat = std('#d7a14a', 0.6, 0.4, { emissive: '#3a2608', emissiveIntensity: 0.45 });

  const dips = new THREE.InstancedMesh(dipGeo, dipMat, DIP_PER_OCT * 8);
  const caps = new THREE.InstancedMesh(capGeo, capMat, DIP_PER_OCT * 2 * 8);
  const quads = new THREE.InstancedMesh(quadGeo, quadMat, QUAD_PER_OCT * 8);

  let di = 0, ci = 0, qi = 0;
  for (let k = 0; k < 8; k++) {
    const a0 = k * OCT + ARC_MARGIN;
    const a1 = (k + 1) * OCT - ARC_MARGIN;
    const arcLen = (a1 - a0) * RING_R;
    const elements = [];
    for (let g = 0; g < 49; g++) {
      elements.push('d', 'd', 'd', 'q');
    }
    for (let g = 0; g < 7; g++) elements.push('d');
    const used = DIP_PER_OCT * DIP_LEN + QUAD_PER_OCT * QUAD_LEN;
    const gap = (arcLen - used) / elements.length;
    let s = 0;
    for (const type of elements) {
      if (type === 'd') {
        const mid = s + DIP_LEN / 2;
        const ang = a0 + mid / RING_R;
        dummy.position.copy(ringPos(ang, RING_R, TUNNEL_Y));
        dummy.rotation.set(0, -ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dips.setMatrixAt(di++, dummy.matrix);
        for (const dir of [-1, 1]) {
          const ca = ang + dir * (BODY_LEN / 2 + CAP_LEN / 2 - 0.01) / RING_R;
          dummy.position.copy(ringPos(ca, RING_R, TUNNEL_Y));
          dummy.rotation.set(0, -ca, 0);
          dummy.updateMatrix();
          caps.setMatrixAt(ci++, dummy.matrix);
        }
        s += DIP_LEN + gap;
      } else {
        const mid = s + QUAD_LEN / 2;
        const ang = a0 + mid / RING_R;
        dummy.position.copy(ringPos(ang, RING_R, TUNNEL_Y));
        dummy.rotation.set(0, -ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        quads.setMatrixAt(qi++, dummy.matrix);
        s += QUAD_LEN + gap;
      }
    }
  }
  dips.count = di; caps.count = ci; quads.count = qi;
  dips.instanceMatrix.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  quads.instanceMatrix.needsUpdate = true;
  tunnel.add(dips, caps, quads);

  group.add(tunnel);
  return tunnel;
}

// ---------------------------------------------------------------------------
// Injector chain (schematic, on the inner plain)
// ---------------------------------------------------------------------------

function injectorMaterials() {
  return {
    glass: new THREE.MeshPhysicalMaterial({
      color: '#ffb24d', roughness: 0.16, metalness: 0.1, clearcoat: 1,
      transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide,
      emissive: '#5a2c08', emissiveIntensity: 0.6,
    }),
    core: new THREE.MeshBasicMaterial({ color: '#ffd68c', toneMapped: false, transparent: true, opacity: 0.95 }),
  };
}

function closedGroundCurve(cx, cz, radius, lift, samples = 48) {
  const pts = [];
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * TAU;
    const x = cx + Math.cos(a) * radius, z = cz + Math.sin(a) * radius;
    pts.push(new THREE.Vector3(x, heightAt(x, z) + lift, z));
  }
  return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
}

function bezierPoints(a, b, c, d, yLift, n = 28) {
  const pts = [];
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), C = new THREE.Vector3(...c), D = new THREE.Vector3(...d);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = new THREE.Vector3().copy(A).multiplyScalar((1 - t) ** 3)
      .addScaledVector(B, 3 * (1 - t) ** 2 * t)
      .addScaledVector(C, 3 * (1 - t) * t * t)
      .addScaledVector(D, t ** 3);
    p.y = heightAt(p.x, p.z) + yLift;
    pts.push(p);
  }
  return pts;
}

function addPierRow(group, curve, count, radius, lift, mat) {
  const geo = new THREE.BoxGeometry(radius, 1, radius);
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const p = curve.getPoint(i / count);
    const ground = heightAt(p.x, p.z);
    const top = p.y - lift;
    const h = Math.max(0.5, top - ground + 0.6);
    dummy.position.set(p.x, ground + h / 2 - 0.3, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  group.add(inst);
}

function buildInjectors(group) {
  const inj = new THREE.Group();
  inj.name = 'injectors';
  const mats = injectorMaterials();
  const pierMat = std('#8d8b84', 0.1, 0.9);
  const anchors = [];

  const addRing = (name, cx, cz, radius, tubeR, lift, samples, segs, piers, pierR) => {
    const curve = closedGroundCurve(cx, cz, radius, lift, samples);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, tubeR, 8, true), mats.glass);
    mesh.renderOrder = 6;
    mesh.name = name;
    inj.add(mesh);
    const core = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(segs, 360), tubeR * 0.2, 5, true), mats.core);
    core.renderOrder = 5;
    inj.add(core);
    if (piers) {
      const pg = new THREE.BoxGeometry(pierR, 1, pierR);
      const inst = new THREE.InstancedMesh(pg, pierMat, piers);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < piers; i++) {
        const p = curve.getPoint(i / piers);
        const ground = heightAt(p.x, p.z);
        const top = p.y - tubeR;
        const h = Math.max(0.4, top - ground + 0.5);
        dummy.position.set(p.x, ground + h / 2 - 0.25, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inj.add(inst);
    }
    return curve;
  };

  // SPS: 6.9 km, the last injector before the LHC.
  const spsCurve = addRing('spsRing', SPS.x, SPS.z, SPS.r, 3.3, 5.2, 64, 640, 96, 2.2);

  // PS: 628 m. PSB: 157 m. Both sit inside the SPS ring, as at CERN.
  addRing('psRing', PS.x, PS.z, PS.r, 2.1, 4.2, 40, 300, 28, 1.5);
  addRing('psbRing', PSB.x, PSB.z, PSB.r, 1.25, 3.0, 24, 140, 12, 1.0);

  // Linac4: a straight 90 m line feeding the PS Booster.
  const dx = SPS.x - PSB.x, dz = SPS.z - PSB.z;
  const dl = Math.hypot(dx, dz);
  const ux = dx / dl, uz = dz / dl;
  const lStart = { x: PSB.x - ux * (PSB.r + 95), z: PSB.z - uz * (PSB.r + 95) };
  const lEnd = { x: PSB.x - ux * PSB.r, z: PSB.z - uz * PSB.r };
  const lPts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = lerp(lStart.x, lEnd.x, t), z = lerp(lStart.z, lEnd.z, t);
    lPts.push(new THREE.Vector3(x, heightAt(x, z) + 2.6, z));
  }
  const linacCurve = new THREE.CatmullRomCurve3(lPts);
  const linac = new THREE.Mesh(new THREE.TubeGeometry(linacCurve, 36, 1.25, 7, false), mats.glass);
  linac.renderOrder = 6;
  inj.add(linac);
  inj.add(new THREE.Mesh(new THREE.TubeGeometry(linacCurve, 36, 0.28, 5, false), mats.core));
  addPierRow(inj, linacCurve, 7, 1.0, 1.0, pierMat);

  // Transfer lines: PS -> SPS, SPS -> LHC Point 1, SPS -> LHC Point 5.
  const transferMat = mats.glass.clone();
  transferMat.color.set('#ffc46b');
  const addTransfer = (pts, tubeR, pierCount) => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 100, tubeR, 7, false), transferMat);
    mesh.renderOrder = 6;
    inj.add(mesh);
    const core = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, tubeR * 0.19, 4, false), mats.core);
    core.renderOrder = 5;
    inj.add(core);
    addPierRow(inj, curve, pierCount, tubeR * 0.55, tubeR + 0.4, pierMat);
  };

  // PS edge toward the nearest SPS point, then SPS point nearest PS.
  const sDir = { x: PS.x - SPS.x, z: PS.z - SPS.z };
  const sLen = Math.hypot(sDir.x, sDir.z);
  const spsAtPS = { x: SPS.x + (sDir.x / sLen) * SPS.r, z: SPS.z + (sDir.z / sLen) * SPS.r };
  const psDir = { x: spsAtPS.x - PS.x, z: spsAtPS.z - PS.z };
  const psLen = Math.hypot(psDir.x, psDir.z);
  const psEdge = { x: PS.x + (psDir.x / psLen) * PS.r, z: PS.z + (psDir.z / psLen) * PS.r };
  const mid1 = { x: lerp(psEdge.x, spsAtPS.x, 0.35) + 0, z: lerp(psEdge.z, spsAtPS.z, 0.35) + 35 };
  const mid2 = { x: lerp(psEdge.x, spsAtPS.x, 0.7), z: lerp(psEdge.z, spsAtPS.z, 0.7) - 30 };
  addTransfer(bezierPoints([psEdge.x, 0, psEdge.z], [mid1.x, 0, mid1.z], [mid2.x, 0, mid2.z], [spsAtPS.x, 0, spsAtPS.z], 8.5), 2.7, 11);

  const addLhcTransfer = (targetAngle, control1, control2) => {
    const tx = Math.cos(targetAngle), tz = Math.sin(targetAngle);
    // SPS point closest to this LHC access point.
    const vx = tx * RING_R - SPS.x, vz = tz * RING_R - SPS.z;
    const vl = Math.hypot(vx, vz);
    const sx = SPS.x + (vx / vl) * SPS.r, sz = SPS.z + (vz / vl) * SPS.r;
    // Stop just outside the cutaway rim, where the transfer line dives underground.
    const ex = tx * (RING_R - 170), ez = tz * (RING_R - 170);
    addTransfer(bezierPoints([sx, 0, sz], [control1[0], 0, control1[1]], [control2[0], 0, control2[1]], [ex, 0, ez], 10.5), 2.9, 34);
  };
  addLhcTransfer(0, [1500, 560], [3250, 280]);
  addLhcTransfer(Math.PI, [-2400, 560], [-3480, 290]);

  // Label anchors.
  const spsLabelPoint = spsCurve.getPoint(0.08);
  anchors.push({ id: 'sps', pos: new THREE.Vector3(spsLabelPoint.x, spsLabelPoint.y + 16, spsLabelPoint.z) });
  const psTop = new THREE.Vector3(PS.x + PS.r * 0.72, heightAt(PS.x, PS.z) + 18, PS.z - PS.r * 0.72);
  anchors.push({ id: 'ps', pos: psTop });
  const lMid = lPts[3].clone();
  anchors.push({ id: 'linac4', pos: new THREE.Vector3(lMid.x, lMid.y + 12, lMid.z) });

  group.add(inj);
  return { group: inj, anchors };
}

// ---------------------------------------------------------------------------
// Surface compounds and wayfinding signs
// ---------------------------------------------------------------------------

function signTexture(eyebrow, title, accent) {
  return canvasTexture(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#121920'); g.addColorStop(1, '#0b1015');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent; ctx.fillRect(0, 0, 26, h);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(64, 54, w - 128, 2);
    ctx.font = '600 38px "JetBrains Mono", "Courier New", monospace';
    ctx.fillStyle = accent;
    ctx.textBaseline = 'top';
    ctx.fillText(eyebrow.toUpperCase(), 64, 84);
    ctx.fillStyle = '#f4f1e8';
    let size = 176;
    ctx.font = `700 ${size}px "Instrument Sans", Arial, sans-serif`;
    while (ctx.measureText(title).width > w - 128 && size > 42) {
      size -= 4;
      ctx.font = `700 ${size}px "Instrument Sans", Arial, sans-serif`;
    }
    ctx.fillText(title, 58, 168);
    ctx.fillStyle = 'rgba(244,241,232,0.62)';
    ctx.font = '500 34px "Instrument Sans", Arial, sans-serif';
    ctx.fillText('LARGE HADRON COLLIDER  /  100 m BELOW', 64, h - 86);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(64, h - 116, w - 128, 2);
  });
}

function windowTexture() {
  return canvasTexture(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#0e1b24'; ctx.fillRect(0, 0, w, h);
    const bays = 14;
    const bw = w / bays;
    for (let i = 0; i < bays; i++) {
      const g = ctx.createLinearGradient(0, 10, 0, h - 10);
      g.addColorStop(0, '#2e6c84'); g.addColorStop(0.55, '#1b4a60'); g.addColorStop(1, '#123445');
      ctx.fillStyle = g;
      ctx.fillRect(i * bw + 5, 10, bw - 10, h - 20);
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(i * bw + 7, 12, 2, h - 24);
    }
    ctx.fillStyle = '#aeb8bd';
    ctx.fillRect(0, 0, w, 6); ctx.fillRect(0, h - 6, w, 6);
  }, { wrapS: THREE.RepeatWrapping });
}

function solarTexture() {
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#132840'; ctx.fillRect(0, 0, w, h);
    const cols = 8, rows = 4;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const g = ctx.createLinearGradient(i * w / cols, j * h / rows, (i + 1) * w / cols, (j + 1) * h / rows);
      g.addColorStop(0, '#2a5a8c'); g.addColorStop(1, '#173a60');
      ctx.fillStyle = g;
      ctx.fillRect(i * w / cols + 3, j * h / rows + 3, w / cols - 6, h / rows - 6);
    }
    ctx.strokeStyle = 'rgba(200,220,240,0.25)'; ctx.lineWidth = 2;
    for (let i = 0; i <= cols; i++) { ctx.beginPath(); ctx.moveTo(i * w / cols, 0); ctx.lineTo(i * w / cols, h); ctx.stroke(); }
    for (let j = 0; j <= rows; j++) { ctx.beginPath(); ctx.moveTo(0, j * h / rows); ctx.lineTo(w, j * h / rows); ctx.stroke(); }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
}

function containerTexture(hex) {
  const base = new THREE.Color(hex);
  const dark = base.clone().multiplyScalar(0.68);
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#' + base.getHexString(); ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(x, 0, 5, h);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x + 8, 0, 3, h);
    }
    ctx.fillStyle = '#' + dark.getHexString();
    ctx.fillRect(0, 0, w, 8); ctx.fillRect(0, h - 8, w, 8);
    ctx.fillStyle = '#d9d7cf';
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.fillText('CERN', 28, 74);
    ctx.font = '500 17px "JetBrains Mono", monospace';
    ctx.fillText('LHC / 01', 30, 98);
  }, { wrapS: THREE.RepeatWrapping });
}

function gableRoofGeometry(w, d, rise) {
  const hw = w / 2, hd = d / 2;
  const v = [
    -hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd,  // eaves 0..3
    -hw, rise, 0, hw, rise, 0,                        // ridge 4..5
  ];
  const idx = [
    0, 1, 5, 0, 5, 4,   // back slope
    2, 3, 4, 2, 4, 5,   // front slope
    0, 4, 3,            // gable end -x
    1, 2, 5,            // gable end +x
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function addBuilding(parent, opts, mats) {
  const { x, z, w, h, d, body, rows = [], gable = false, door = null, roofDark = '#4a4f55' } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const bodyMat = std(body, 0.05, 0.86);
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  base.position.y = h / 2;
  base.castShadow = true; base.receiveShadow = true;
  g.add(base);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.55, d + 0.5), std('#74736f', 0.05, 0.95));
  plinth.position.y = 0.27;
  g.add(plinth);

  if (gable) {
    const roof = new THREE.Mesh(gableRoofGeometry(w + 1.2, d + 1.6, Math.min(4.2, d * 0.2)), std('#8d969d', 0.35, 0.55));
    roof.position.y = h;
    roof.castShadow = true;
    g.add(roof);
  } else {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.4, d + 1.0), std(roofDark, 0.25, 0.7));
    roof.position.y = h + 0.16;
    roof.castShadow = true;
    g.add(roof);
    const n = Math.max(1, Math.round(w / 16));
    for (let i = 0; i < n; i++) {
      const unit = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.15, 2.3), std('#a9afb4', 0.45, 0.5));
      unit.position.set(-w / 2 + (i + 0.5) * (w / n), h + 1.05, (i % 2 ? 1 : -1) * d * 0.18);
      unit.castShadow = true;
      g.add(unit);
    }
  }

  // Window ribbons on the long facades, with deep reveals.
  for (const rowY of rows) {
    for (const side of [1, -1]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.84, 1.7), mats.window);
      win.position.set(0, rowY, side * (d / 2 + 0.035));
      if (side < 0) win.rotation.y = Math.PI;
      g.add(win);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.16, 0.3), std('#e4e1d8', 0.2, 0.7));
      sill.position.set(0, rowY - 0.96, side * (d / 2 + 0.12));
      g.add(sill);
    }
    for (const side of [1, -1]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(d * 0.76, 1.7), mats.window);
      win.position.set(side * (w / 2 + 0.035), rowY, 0);
      win.rotation.y = side * Math.PI / 2;
      g.add(win);
    }
  }

  if (door) {
    const dg = new THREE.Group();
    dg.position.set(door.x, 0, d / 2 + 0.08);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(door.w + 0.7, door.h + 0.6, 0.16), std('#5f6468', 0.3, 0.6));
    frame.position.y = (door.h + 0.6) / 2;
    dg.add(frame);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(door.w, door.h, 0.2), std(door.color || '#334756', 0.35, 0.5));
    leaf.position.y = door.h / 2;
    dg.add(leaf);
    for (let i = 1; i < 6; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(door.w, 0.06, 0.22), std('#1c2a34', 0.2, 0.7));
      slat.position.set(0, i * door.h / 6, 0.02);
      dg.add(slat);
    }
    g.add(dg);
  }

  parent.add(g);
  return g;
}

function buildCompounds(group, pickables, colliders) {
  const result = new THREE.Group();
  result.name = 'surfaceCompounds';
  const carSpots = [];
  const mats = { window: new THREE.MeshBasicMaterial({ map: windowTexture() }) };
  const solarMat = new THREE.MeshBasicMaterial({ map: solarTexture() });
  const contMats = [
    new THREE.MeshStandardMaterial({ map: containerTexture('#2f7d8c'), roughness: 0.6, metalness: 0.3 }),
    new THREE.MeshStandardMaterial({ map: containerTexture('#c56d3c'), roughness: 0.6, metalness: 0.3 }),
  ];
  const poleMat = std('#3d474f', 0.55, 0.45);
  const carColors = ['#e7e5df', '#aeb6bd', '#3b4b5c', '#8f2f2a', '#2e3238', '#d5cfc2', '#536976', '#c9c9c9'];

  const expByPoint = new Map(EXPERIMENTS.map((e) => [e.point, e]));

  ACCESS_POINTS.forEach((ap) => {
    const exp = expByPoint.get(ap.point) || null;
    const big = !!exp;
    const yaw = -(ap.angle + Math.PI / 2);
    const comp = new THREE.Group();
    comp.position.set(Math.cos(ap.angle) * RING_R, PAD_Y, Math.sin(ap.angle) * RING_R);
    comp.rotation.y = yaw;
    result.add(comp);

    const depth = (big ? PAD_OUTER : PAD_INNER + 105) - PAD_INNER;
    const halfT = big ? PAD_HALF_T : 34;
    const zMid = -(PAD_INNER + depth / 2);

    // Pad slab.
    const padTex = TEX.concrete.clone();
    padTex.needsUpdate = true;
    padTex.repeat.set(big ? 9 : 5, big ? 12 : 7);
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, color: '#d4d0c6', roughness: 0.95, metalness: 0 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(halfT * 2, 0.36, depth), padMat);
    pad.position.set(0, -0.18, zMid);
    pad.receiveShadow = true;
    comp.add(pad);
    pickables.push(pad);

    // Keep the central access lane legible.
    const lane = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.04, depth * 0.62), std('#5b5f62', 0.05, 0.92));
    lane.position.set(0, 0.025, -(PAD_INNER + depth * 0.31));
    comp.add(lane);
    for (let i = 0; i < 6; i++) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 2.6), new THREE.MeshBasicMaterial({ color: '#e8e3d5' }));
      dash.position.set(0, 0.055, -(PAD_INNER + 18 + i * (depth * 0.58 / 6)));
      comp.add(dash);
    }

    const accent = exp ? exp.accent : '#9fb8cc';
    const eyebrow = exp ? `${ap.detail.toUpperCase()}  /  ${exp.pointName.split(', ')[1].toUpperCase()}` : ap.detail.toUpperCase();
    const title = big ? exp.name : ap.name;
    const signTex = signTexture(eyebrow, title, accent);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.38, roughness: 0.7, metalness: 0.1,
    });

    const sx = big ? 42 : 18;
    const sw = big ? 22 : 16, sh = big ? 11 : 7.5, sy = big ? 14.2 : 11.4;
    const sz = -228;
    for (const dir of [1, -1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), signMat);
      face.position.set(sx, sy, sz + dir * 0.19);
      face.rotation.y = dir > 0 ? 0 : Math.PI;
      comp.add(face);
    }
    const box = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.5, sh + 0.5, 0.34), std('#0c1116', 0.55, 0.45));
    box.position.set(sx, sy, sz);
    box.castShadow = true;
    comp.add(box);
    for (const off of [-sw * 0.28, sw * 0.28]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, sy - sh / 2 + 0.4, 0.65), poleMat);
      post.position.set(sx + off, (sy - sh / 2 + 0.4) / 2, sz - 0.26);
      post.castShadow = true;
      comp.add(post);
    }
    // Sign collider in world space.
    const swipe = localToWorld(ap.angle, sx, sz, RING_R, PAD_Y);
    colliders.push({ cx: swipe.x, cz: swipe.z, yaw, hx: sw / 2 + 0.3, hz: 0.6, minY: -110, maxY: PAD_Y + 25 });

    if (big) {
      // Control building (left).
      addBuilding(comp, {
        x: -31, z: -290, w: 38, h: 9.6, d: 13, body: '#e8e4da',
        rows: [3.1, 6.7], door: { x: 8, w: 3.2, h: 3.4, color: '#364b5b' },
      }, mats);
      colliders.push({ ...boxCollider(ap, -31, -290, 19.3, 6.8), minY: PAD_Y - 1, maxY: PAD_Y + 15 });

      // Assembly hall (left rear) with gable roof and a big roller door.
      addBuilding(comp, {
        x: -30, z: -335, w: 40, h: 13.5, d: 22, body: '#cfd0ca', gable: true,
        rows: [8.6], door: { x: 0, w: 10, h: 9.2, color: '#46545e' },
      }, mats);
      colliders.push({ ...boxCollider(ap, -30, -335, 20.4, 11.4), minY: PAD_Y - 1, maxY: PAD_Y + 20 });

      // Visitor pavilion (right).
      addBuilding(comp, {
        x: 35, z: -283, w: 22, h: 7.2, d: 15, body: '#f0ede5',
        rows: [3.9], door: { x: 0, w: 4.2, h: 3.4, color: '#1c3a49' },
      }, mats);
      colliders.push({ ...boxCollider(ap, 35, -283, 11.4, 7.9), minY: PAD_Y - 1, maxY: PAD_Y + 13 });

      // Solar carport (right rear) with 12 cars.
      const canopy = new THREE.Group();
      canopy.position.set(34, 0, -336);
      for (const px of [-17, -6, 6, 17]) for (const pz of [-17, 17]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.3, 0.45), poleMat);
        post.position.set(px, 2.15, pz);
        post.castShadow = true;
        canopy.add(post);
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(38, 0.28, 38), std('#30363c', 0.3, 0.6));
      roof.position.set(0, 4.45, 0);
      roof.rotation.x = 0.045;
      roof.castShadow = true;
      canopy.add(roof);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(37, 37), solarMat);
      panel.rotation.x = -Math.PI / 2 + 0.045;
      panel.position.set(0, 4.62, 0);
      canopy.add(panel);
      comp.add(canopy);
      colliders.push({ ...boxCollider(ap, 34, -336, 19, 19), minY: PAD_Y + 3.9, maxY: PAD_Y + 5.2 });

      for (let i = 0; i < 6; i++) {
        for (const zz of [-349, -329]) {
          carSpots.push({ angle: ap.angle, lx: 34 - 12.5 + i * 5, lz: zz, yaw: (i % 2 ? 0 : Math.PI), color: carColors[(ap.point * 5 + i * 3 + (zz === -349 ? 1 : 4)) % carColors.length] });
        }
      }

      // Containers beside the assembly hall.
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.7, 2.5), contMats[0]);
      c1.position.set(9, 1.35, -340); c1.rotation.y = Math.PI / 2; c1.castShadow = true; comp.add(c1);
      const c2 = c1.clone(); c2.material = contMats[1]; c2.position.set(9, 4.08, -340); comp.add(c2);
      const c3 = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.7, 2.5), contMats[0]);
      c3.position.set(16, 1.35, -334); c3.rotation.y = Math.PI / 2; c3.castShadow = true; comp.add(c3);

      // Low planters flank the front of the pad.
      for (const [px, pz] of [[-56, -212], [56, -212], [-56, -252], [56, -252]]) {
        const pl = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.8, 4.5), std('#8c877b', 0.05, 1));
        pl.position.set(px, 0.4, pz); comp.add(pl);
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 1), std('#51774a', 0, 0.95, { flatShading: true }));
        bush.position.set(px, 2.1, pz); bush.scale.y = 0.8; comp.add(bush);
      }
    } else {
      // Technical station at Points 3, 4, 6 and 7.
      addBuilding(comp, {
        x: -12, z: -266, w: 28, h: 6.8, d: 14, body: '#e4e1d8',
        rows: [3.5], door: { x: 6, w: 4.0, h: 4.4, color: '#3f5260' },
      }, mats);
      colliders.push({ ...boxCollider(ap, -12, -266, 14.4, 7.5), minY: PAD_Y - 1, maxY: PAD_Y + 12 });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.7, 2.5), contMats[Math.min(1, ap.point % 2)]);
      c1.position.set(20, 1.35, -272); c1.rotation.y = Math.PI / 2; c1.castShadow = true; comp.add(c1);
      for (let i = 0; i < 3; i++) {
        carSpots.push({ angle: ap.angle, lx: 14 + i * 5.2, lz: -242, yaw: 0, color: carColors[(i * 3 + ap.point) % carColors.length] });
      }
      const pl = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.7, 3.5), std('#8c877b', 0.05, 1));
      pl.position.set(-28, 0.35, -215); comp.add(pl);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), std('#51774a', 0, 0.95, { flatShading: true }));
      bush.position.set(-28, 1.8, -215); bush.scale.y = 0.8; comp.add(bush);
    }

    // Light masts at the front corners.
    for (const px of big ? [-57, 57] : [-31, 31]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 12, 6), poleMat);
      pole.position.set(px, 6, -211);
      pole.castShadow = true;
      comp.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 0.9), std('#4b545b', 0.4, 0.5));
      head.position.set(px - Math.sign(px) * 1.0, 12.0, -211);
      comp.add(head);
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.65), new THREE.MeshBasicMaterial({ color: '#fff2d0' }));
      lamp.position.set(px - Math.sign(px) * 1.0, 11.75, -210.97);
      lamp.rotation.x = Math.PI / 2;
      comp.add(lamp);
    }
  });

  // Cars: instanced bodies, cabins and underbodies across all pads.
  if (carSpots.length) {
    const dummy = new THREE.Object3D();
    const bodyGeo = new THREE.BoxGeometry(1.82, 0.68, 4.3);
    const cabinGeo = new THREE.BoxGeometry(1.6, 0.62, 2.2);
    const underGeo = new THREE.BoxGeometry(1.66, 0.24, 3.95);
    const bodyMat = std('#ffffff', 0.55, 0.35);
    const cabinMat = std('#1a2a35', 0.4, 0.2);
    const underMat = std('#17191c', 0.1, 0.85);
    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, carSpots.length);
    const cabins = new THREE.InstancedMesh(cabinGeo, cabinMat, carSpots.length);
    const unders = new THREE.InstancedMesh(underGeo, underMat, carSpots.length);
    const cTmp = new THREE.Color();
    carSpots.forEach((s, i) => {
      const p = localToWorld(s.angle, s.lx, s.lz, RING_R, PAD_Y);
      const yaw = -(s.angle + Math.PI / 2) + s.yaw;
      const yb = PAD_Y + 0.56;
      dummy.position.set(p.x, yb, p.z); dummy.rotation.set(0, yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); bodies.setMatrixAt(i, dummy.matrix);
      bodies.setColorAt(i, cTmp.set(s.color));
      dummy.position.set(p.x, yb + 0.62, p.z); dummy.rotation.set(0, yaw, 0); dummy.updateMatrix(); cabins.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, PAD_Y + 0.22, p.z); dummy.rotation.set(0, yaw, 0); dummy.updateMatrix(); unders.setMatrixAt(i, dummy.matrix);
    });
    bodies.instanceMatrix.needsUpdate = true; cabins.instanceMatrix.needsUpdate = true; unders.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    bodies.frustumCulled = false; cabins.frustumCulled = false; unders.frustumCulled = false;
    result.add(bodies, cabins, unders);
  }

  group.add(result);
  return result;
}

function boxCollider(ap, lx, lz, hx, hz) {
  const p = localToWorld(ap.angle, lx, lz, RING_R, 0);
  return { cx: p.x, cz: p.z, yaw: -(ap.angle + Math.PI / 2), hx, hz };
}

// ---------------------------------------------------------------------------

export function buildRing(scene) {
  const group = new THREE.Group();
  group.name = 'ring';
  const pickables = [];
  const colliders = [];

  buildTunnel(group);
  const inj = buildInjectors(group);
  buildCompounds(group, pickables, colliders);

  scene.add(group);
  return { group, pickables, colliders, injectorAnchors: inj.anchors };
}
