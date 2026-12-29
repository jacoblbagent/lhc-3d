// The four detector caverns and their detectors, built in hall-local space:
// local +X runs along the beam, +Y is up, +Z points inward toward the ring centre.

import * as THREE from 'three';
import {
  EXPERIMENTS, RING_R, TAU, TUNNEL_Y, HALL_FLOOR_Y, HALL_HALF_X, HALL_HALF_Z,
  HALL_BACK_H, HALL_SIDE_H, RAMP_HALF, RAMP_END,
} from './config.js';
import { TEX, canvasTexture, noiseFill, mulberry32, localToWorld, frameAt, lerp, clamp } from './utils.js';

const RAMP_LOCAL_Z0 = HALL_HALF_Z - 0.3;

function std(color, metalness = 0.4, roughness = 0.5, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

// The family of materials, tuned for both direct sun and the cool interior fill.
const MAT = {
  steel: std('#a3adb5', 0.6, 0.34),
  steelDark: std('#59656f', 0.45, 0.45),
  frame: std('#414d57', 0.4, 0.46),
  silver: std('#cbd2d7', 0.68, 0.28, { map: TEX.metal }),
  red: std('#cc4032', 0.35, 0.38, { emissive: '#2a0906', emissiveIntensity: 0.3 }),
  redDark: std('#983027', 0.35, 0.46),
  orange: std('#e2803e', 0.35, 0.42),
  copper: std('#cf7f44', 0.62, 0.32),
  gold: std('#daa94e', 0.62, 0.3),
  teal: std('#338fa3', 0.32, 0.38, { emissive: '#062a32', emissiveIntensity: 0.35 }),
  tealDark: std('#266f83', 0.32, 0.42),
  blue: std('#3469a4', 0.32, 0.38, { emissive: '#06192e', emissiveIntensity: 0.3 }),
  navy: std('#274462', 0.32, 0.44),
  yellow: std('#dca43f', 0.25, 0.5, { emissive: '#2d1c05', emissiveIntensity: 0.2 }),
  concrete: std('#8d8a83', 0.05, 0.95),
};

// ---------------------------------------------------------------------------
// Small mesh helpers
// ---------------------------------------------------------------------------

function box(parent, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cylX(parent, radius, len, mat, x = 0, y = 0, z = 0, seg = 36) {
  const g = new THREE.CylinderGeometry(radius, radius, len, seg, 1, false);
  g.rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

function ringX(parent, radius, tube, mat, x = 0, y = 0, stretch = 1, seg = 44) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, seg), mat);
  m.rotation.y = Math.PI / 2;
  m.scale.x = stretch;
  m.position.set(x, y, 0);
  m.castShadow = true;
  parent.add(m);
  return m;
}

// Flat annular face on a wheel, e.g. the segmented steel layers of CMS.
function faceRing(parent, radius, width, mat, x, y) {
  const g = new THREE.RingGeometry(radius - width, radius, 48);
  g.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, 0);
  m.material.side = THREE.DoubleSide;
  parent.add(m);
  return m;
}

// Heavy wheel around the beam axis: disc, hub, rim and radiating spokes.
function addWheel(parent, x, y, radius, thick, discMat, detailMat, spokes = 8, seg = 44) {
  const g = new THREE.Group();
  cylX(g, radius, thick, discMat, 0, 0, 0, seg);
  cylX(g, radius * 0.3, thick + 0.4, detailMat, 0, 0, 0, 24);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.32, 0.27, 6, seg), detailMat);
  rim.rotation.y = Math.PI / 2;
  rim.castShadow = true;
  g.add(rim);
  for (let i = 0; i < spokes; i++) {
    const geo = new THREE.BoxGeometry(thick * 0.5, radius * 0.64, 0.36);
    geo.translate(0, radius * 0.61, 0);
    const s = new THREE.Mesh(geo, detailMat);
    s.rotation.x = (i / spokes) * TAU;
    s.castShadow = true;
    g.add(s);
  }
  g.position.set(x, y, 0);
  parent.add(g);
  return g;
}

// Panel + support frame standing on the floor, used by the forward spectrometers.
function addStation(parent, x, h, w, thick, panelMat, cy) {
  box(parent, thick, h, w, panelMat, x, cy, 0);
  const top = cy + h / 2 + 0.55;
  for (const s of [1, -1]) {
    box(parent, thick + 0.26, top + 0.25, 0.34, MAT.frame, x, (top + 0.25) / 2, s * (w / 2 + 0.25));
    box(parent, 1.25, 0.16, 0.7, MAT.frame, x, 0.08, s * (w / 2 + 0.25));
  }
  box(parent, thick + 0.32, 0.34, w + 0.95, MAT.frame, x, top, 0);
  box(parent, thick + 0.26, 0.3, w + 0.5, MAT.frame, x, cy - h / 2 - 0.27, 0);
}

function addCatwalk(parent, x0, x1, z, y, side) {
  const len = x1 - x0, cx = (x0 + x1) / 2;
  box(parent, len, 0.16, 2.5, std('#6b747c', 0.6, 0.5), cx, y, z);
  for (const xx of [x0 + 0.6, cx, x1 - 0.6]) {
    box(parent, 0.3, y, 0.3, MAT.frame, xx, y / 2, z - side * 0.95);
    box(parent, 0.3, y, 0.3, MAT.frame, xx, y / 2, z + side * 0.95);
  }
  const zr = z + side * 1.2;
  box(parent, len, 0.085, 0.085, MAT.yellow, cx, y + 1.12, zr);
  box(parent, len, 0.06, 0.06, MAT.yellow, cx, y + 0.62, zr);
  box(parent, len, 0.2, 0.05, MAT.yellow, cx, y + 0.2, zr);
  const n = Math.max(2, Math.round(len / 4.6));
  for (let i = 0; i <= n; i++) {
    const xx = lerp(x0 + 0.1, x1 - 0.1, i / n);
    box(parent, 0.075, 1.15, 0.075, MAT.yellow, xx, y + 0.58, zr);
  }
}

// ---------------------------------------------------------------------------
// Canvas textures for floors, signs and hazard tape
// ---------------------------------------------------------------------------

function hazardTexture() {
  return canvasTexture(512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#e5b23c'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#16181b';
    for (let x = -h; x < w + h; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.lineTo(x + h + 30, 0); ctx.lineTo(x + 30, h);
      ctx.closePath(); ctx.fill();
    }
  }, { wrapS: THREE.RepeatWrapping });
}

const FOOTPRINT = {
  atlas: [-27, 27, -15.5, 15.5],
  alice: [-11, 30, -11.5, 11.5],
  cms: [-14.5, 14.5, -10, 10],
  lhcb: [-10, 30, -9.5, 9.5],
};

function hallFloorTexture(exp, rng) {
  const W = 1024, H = 832;
  const px = (lx) => ((lx + 48) / 96) * W;
  const py = (lz) => ((lz + 39) / 78) * H;
  const sx = (m) => (m / 96) * W;
  const sy = (m) => (m / 78) * H;
  return canvasTexture(W, H, (ctx) => {
    noiseFill(ctx, W, H, '#9d9a92', 16, rng, 2);
    // Expansion joints every 6 m.
    ctx.strokeStyle = 'rgba(45,43,40,0.42)';
    ctx.lineWidth = 2;
    for (let lx = -48; lx <= 48; lx += 6) { ctx.beginPath(); ctx.moveTo(px(lx), 0); ctx.lineTo(px(lx), H); ctx.stroke(); }
    for (let lz = -36; lz <= 36; lz += 6) { ctx.beginPath(); ctx.moveTo(0, py(lz)); ctx.lineTo(W, py(lz)); ctx.stroke(); }
    // Grime near the walls.
    const grime = ctx.createLinearGradient(0, 0, 0, H);
    grime.addColorStop(0, 'rgba(30,28,25,0.42)'); grime.addColorStop(0.18, 'rgba(30,28,25,0)');
    grime.addColorStop(0.86, 'rgba(30,28,25,0)'); grime.addColorStop(1, 'rgba(30,28,25,0.28)');
    ctx.fillStyle = grime; ctx.fillRect(0, 0, W, H);

    // Painted safety rectangle around the detector footprint.
    const [x0, x1, z0, z1] = FOOTPRINT[exp.id];
    ctx.strokeStyle = 'rgba(238,184,58,0.92)';
    ctx.lineWidth = Math.max(5, sx(0.34));
    ctx.strokeRect(px(x0), py(z0), px(x1) - px(x0), py(z1) - py(z0));
    ctx.strokeStyle = 'rgba(238,184,58,0.55)';
    ctx.lineWidth = Math.max(3, sx(0.18));
    ctx.strokeRect(px(x0 - 1.6), py(z0 - 1.6), px(x1 + 1.6) - px(x0 - 1.6), py(z1 + 1.6) - py(z0 - 1.6));
    // Hazard hatched corners.
    const corners = [[x0, z0, 1, 1], [x1, z0, -1, 1], [x0, z1, 1, -1], [x1, z1, -1, -1]];
    for (const [cx, cz, dx, dz] of corners) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(px(cx + (dx < 0 ? -4 : 0)), py(cz + (dz < 0 ? -1.2 : 0)), sx(4), sy(1.2 * 1));
      if (dz > 0) ctx.rect(px(cx + (dx < 0 ? -4 : 0)), py(cz), sx(4), sy(1.2));
      ctx.restore();
    }

    // Walkway from the ramp mouth to the detector.
    ctx.fillStyle = 'rgba(52,74,86,0.50)';
    ctx.fillRect(px(-1.5), py(12), sx(3.0), sy(26.5));
    ctx.strokeStyle = 'rgba(236,232,220,0.65)';
    ctx.lineWidth = 4; ctx.setLineDash([sx(1.4), sx(1.0)]);
    ctx.beginPath(); ctx.moveTo(px(0), py(37.5)); ctx.lineTo(px(0), py(18)); ctx.stroke();
    ctx.setLineDash([]);

    // Ghosted floor lettering, upright when viewed from the hall front.
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(238,234,222,0.40)';
    ctx.font = `800 ${Math.round(sx(4.2))}px "Instrument Sans", Arial, sans-serif`;
    ctx.fillText(exp.name, px(0), py(33.2));
    ctx.fillStyle = 'rgba(238,184,58,0.68)';
    ctx.font = `600 ${Math.round(sx(0.95))}px "JetBrains Mono", "Courier New", monospace`;
    ctx.fillText(`${exp.pointName.toUpperCase()}  ·  ${exp.facts[2][1]}`, px(0), py(35.3));

    // Keep-clear strip at the front edge.
    ctx.strokeStyle = 'rgba(238,184,58,0.7)';
    ctx.lineWidth = 5;
    ctx.strokeRect(px(-46), py(36.4), sx(92), sy(3.4));
    ctx.fillStyle = 'rgba(238,184,58,0.75)';
    ctx.font = `600 ${Math.round(sx(0.8))}px "JetBrains Mono", "Courier New", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('KEEP CLEAR  /  HALL FLOOR  /  -100 m', px(-44.5), py(38.1));
    // Scuffs and oil spots.
    for (let i = 0; i < 26; i++) {
      const x = sx(-42) + rng() * sx(84), y = sy(-32) + rng() * sy(68), r = sx(0.3 + rng() * 1.4);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(25,23,20,0.24)'); g.addColorStop(1, 'rgba(25,23,20,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  });
}

function hallSignTexture(exp) {
  return canvasTexture(1024, 232, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#131a21'); g.addColorStop(1, '#0b1015');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = exp.accent; ctx.fillRect(0, 0, 14, h);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(44, 162, w - 88, 2);
    ctx.textBaseline = 'top';
    ctx.font = '600 25px "JetBrains Mono", "Courier New", monospace';
    ctx.fillStyle = exp.accent;
    ctx.fillText(exp.pointName.toUpperCase(), 46, 19);
    ctx.fillStyle = '#f4f1e8';
    let size = 158;
    ctx.font = `700 ${size}px "Instrument Sans", Arial, sans-serif`;
    while (ctx.measureText(exp.name).width > w - 300 && size > 70) { size -= 4; ctx.font = `700 ${size}px "Instrument Sans", Arial, sans-serif`; }
    ctx.fillText(exp.name, 40, 45);
    ctx.font = '600 20px "JetBrains Mono", "Courier New", monospace';
    ctx.fillStyle = 'rgba(244,241,232,0.74)';
    ctx.textAlign = 'right';
    const spec = exp.facts.slice(0, 3).map((f) => f[1]).join('  ·  ');
    ctx.fillText(spec, w - 42, 174);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(46, 158, w - 92, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.font = '500 18px "JetBrains Mono", "Courier New", monospace';
    ctx.fillText('LHC  /  100 m BELOW', w - 42, 28);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  });
}

function containerTexture(hex) {
  const base = new THREE.Color(hex);
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#' + base.getHexString(); ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(x, 0, 5, h);
      ctx.fillStyle = 'rgba(255,255,255,0.09)'; ctx.fillRect(x + 8, 0, 3, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, w, 8); ctx.fillRect(0, h - 8, w, 8);
    ctx.fillStyle = '#dedbd2';
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText('CERN', 24, 70);
    ctx.font = '500 16px "JetBrains Mono", monospace';
    ctx.fillText('LHC  /  ' + (hex === '#2f7d8c' ? 'TS' : 'AL'), 26, 94);
  }, { wrapS: THREE.RepeatWrapping });
}

// ---------------------------------------------------------------------------
// Detector models
// ---------------------------------------------------------------------------

function buildAtlas(det, cy) {
  // Beamline and inner detector.
  cylX(det, 0.55, 38, MAT.steelDark, 0, cy, 0, 20);
  cylX(det, 1.35, 11.5, MAT.gold, 0, cy, 0, 32);
  ringX(det, 1.38, 0.16, MAT.copper, -5.8, cy, 1, 28);
  ringX(det, 1.38, 0.16, MAT.copper, 5.8, cy, 1, 28);
  cylX(det, 2.05, 14, MAT.silver, 0, cy, 0, 32);
  for (const x of [-7.05, 7.05]) ringX(det, 2.08, 0.16, MAT.copper, x, cy, 1, 32);

  // Solenoid cryostat with cooling bands.
  cylX(det, 3.55, 27, MAT.silver, 0, cy, 0, 40);
  for (const x of [-12.8, -8.6, -4.3, 0, 4.3, 8.6, 12.8]) {
    ringX(det, 3.6, 0.15, x === 0 ? MAT.copper : MAT.steelDark, x, cy, 1, 40);
  }

  // Barrel calorimeter: three longitudinal segments with absorber rings.
  cylX(det, 5.35, 12.6, MAT.steel, 0, cy, 0, 44);
  for (const x of [-6.3, 6.3]) {
    cylX(det, 5.05, 2.7, MAT.steelDark, x, cy, 0, 44);
    ringX(det, 5.4, 0.2, MAT.copper, x + Math.sign(x) * 1.35, cy, 1, 44);
  }
  for (const x of [-4.2, -2.1, 0, 2.1, 4.2]) ringX(det, 5.38, 0.1, MAT.steelDark, x, cy, 1, 44);

  // Barrel toroid: eight large air-core coils around the beam axis.
  for (let i = 0; i < 8; i++) {
    const phi = (i / 8) * TAU;
    const coil = new THREE.Mesh(new THREE.TorusGeometry(10.65, 1.08, 10, 26), MAT.copper);
    coil.rotation.set(phi, Math.PI / 2, 0);
    coil.scale.x = 1.48;
    coil.position.set(0, cy, 0);
    coil.castShadow = true;
    det.add(coil);
    const caseMat = new THREE.Mesh(new THREE.TorusGeometry(11.38, 0.32, 6, 26), MAT.steelDark);
    caseMat.rotation.set(phi, Math.PI / 2, 0);
    caseMat.scale.x = 1.5;
    caseMat.position.set(0, cy, 0);
    caseMat.castShadow = true;
    det.add(caseMat);
  }
  // Muon chamber layers between the coils.
  for (let i = 0; i < 8; i++) {
    const phi = ((i + 0.5) / 8) * TAU;
    const g = new THREE.BoxGeometry(20, 0.44, 2.35);
    g.translate(0, 9.05, 0);
    const chamber = new THREE.Mesh(g, MAT.teal);
    chamber.rotation.x = phi;
    chamber.position.set(0, cy, 0);
    chamber.castShadow = true;
    det.add(chamber);
  }

  // End-cap toroids and muon wheels, three per side.
  for (const s of [-1, 1]) {
    cylX(det, 4.7, 1.0, MAT.steelDark, s * 13.9, cy, 0, 40);
    ringX(det, 4.7, 0.25, MAT.copper, s * 14.45, cy, 1, 40);
    const radii = [11.3, 11.55, 11.8];
    const xs = [15.6, 18.15, 20.7];
    for (let w = 0; w < 3; w++) {
      addWheel(det, s * xs[w], cy, radii[w], 1.15, MAT.steelDark, MAT.teal, 8, 48);
      // Thin copper coil rings on the wheel's outer face.
      ringX(det, radii[w] - 1.5, 0.17, MAT.copper, s * (xs[w] + 0.62), cy, 1, 48);
    }
    ringX(det, 5.15, 0.72, MAT.copper, s * 22.15, cy, 1, 40);
    ringX(det, 5.15, 0.28, MAT.steelDark, s * 22.85, cy, 1, 40);
  }

  // Support cradles, kept narrow so they do not hide the barrel from the floor.
  for (const x of [-8.6, 8.6]) {
    box(det, 2.9, 8.9, 12.6, MAT.steelDark, x, 4.45, 0);
    box(det, 4.3, 0.6, 14.2, MAT.concrete, x, 0.3, 0);
    box(det, 3.3, 0.55, 13.0, MAT.yellow, x, 8.55, 0);
  }
  box(det, 11.5, 1.7, 2.4, MAT.steelDark, 0, 0.85, 0);
}

function buildCms(det, cy) {
  // Central solenoid and its cryostat.
  cylX(det, 3.4, 12.0, MAT.red, 0, cy, 0, 44);
  for (const x of [-5.2, -3.5, -1.75, 0, 1.75, 3.5, 5.2]) ringX(det, 3.45, 0.17, MAT.steelDark, x, cy, 1, 44);
  cylX(det, 4.05, 12.7, MAT.steel, 0, cy, 0, 44);
  for (const x of [-6.35, 6.35]) {
    ringX(det, 4.12, 0.24, MAT.redDark, x, cy, 1, 44);
    cylX(det, 2.9, 0.9, MAT.gold, x * 0.97, cy, 0, 36);
  }
  cylX(det, 2.8, 8.6, MAT.gold, 0, cy, 0, 32);

  // Barrel return yoke: a solid red barrel built from three thick wheels.
  // The solid shell keeps the silhouette heavy from every angle.
  cylX(det, 7.44, 12.35, MAT.red, 0, cy, 0, 56);
  for (const x of [-6.17, -2.12, 2.12, 6.17]) ringX(det, 7.5, 0.24, MAT.steelDark, x, cy, 1, 56);
  for (const x of [-4.2, 0, 4.2]) {
    addWheel(det, x, cy, 7.62, 3.8, MAT.red, MAT.steelDark, 8, 52);
  }
  // Grey segmentation rings on the wheel shoulders.
  for (const x of [-6.18, -2.22, 2.22, 6.18]) {
    ringX(det, 7.66, 0.14, MAT.steel, x, cy, 1, 52);
  }
  // Muon chamber packages running along the outside of the barrel.
  for (let i = 0; i < 8; i++) {
    const phi = ((i + 0.5) / 8) * TAU;
    const g = new THREE.BoxGeometry(11.2, 0.42, 2.5);
    g.translate(0, 7.7, 0);
    const ch = new THREE.Mesh(g, MAT.teal);
    ch.rotation.x = phi;
    ch.position.set(0, cy, 0);
    ch.castShadow = true;
    det.add(ch);
  }

  // End-cap yoke discs, three per side, stepping down in radius.
  const discs = [[7.35, 7.58, 1.25, MAT.red, MAT.steelDark], [8.9, 7.22, 1.15, MAT.redDark, MAT.steel], [10.35, 6.68, 1.05, MAT.steelDark, MAT.red]];
  for (const s of [-1, 1]) {
    for (const [x, r, t, discMat, detailMat] of discs) {
      addWheel(det, s * x, cy, r, t, discMat, detailMat, 8, 52);
    }
    // End-cap muon chambers sit just outside each disc face.
    const layers = [[7.98, 5.95], [9.48, 5.65], [10.92, 5.2]];
    for (const [layerX, layerR] of layers) {
      for (let i = 0; i < 8; i++) {
        const phi = (i / 8) * TAU;
        const g = new THREE.BoxGeometry(0.28, 2.15, 0.52);
        g.translate(0, layerR, 0);
        const ch = new THREE.Mesh(g, MAT.teal);
        ch.rotation.x = phi;
        ch.position.set(s * layerX, cy, 0);
        ch.castShadow = true;
        det.add(ch);
      }
    }
    // End-cap muon stations beyond the yoke.
    addWheel(det, s * 11.55, cy, 4.6, 0.85, MAT.steel, MAT.teal, 8, 44);
    ringX(det, 5.1, 0.24, MAT.red, s * 11.05, cy, 1, 44);
    ringX(det, 1.95, 0.22, MAT.copper, s * 12.02, cy, 1, 28);
  }

  // Short, sturdy support feet under the barrel.
  for (const x of [-5.4, 5.4]) {
    box(det, 2.9, 4.2, 9.6, MAT.steelDark, x, 2.1, 0);
    box(det, 4.2, 0.55, 11.0, MAT.concrete, x, 0.28, 0);
    box(det, 3.3, 0.55, 10.2, MAT.redDark, x, 4.02, 0);
  }
  box(det, 11.5, 1.1, 2.2, MAT.steelDark, 0, 0.55, 0);
}

function buildAlice(det, cy) {
  // L3 solenoid: large red-orange barrel with eight coil bands and ribbed doors.
  cylX(det, 7.1, 11.6, MAT.red, 0, cy, 0, 48);
  for (let i = -3; i <= 3; i++) ringX(det, 7.16, 0.3, MAT.orange, i * 1.55, cy, 1, 48);
  for (const x of [-5.82, 5.82]) {
    addWheel(det, x, cy, 7.3, 0.85, MAT.redDark, MAT.steel, 8, 48);
    ringX(det, 7.42, 0.22, MAT.steelDark, x + Math.sign(x) * 0.42, cy, 1, 48);
  }
  // Yoke plates around the barrel.
  for (let i = 0; i < 8; i++) {
    const phi = ((i + 0.5) / 8) * TAU;
    const g = new THREE.BoxGeometry(10.6, 0.85, 2.9);
    g.translate(0, 8.3, 0);
    const plate = new THREE.Mesh(g, MAT.steelDark);
    plate.rotation.x = phi;
    plate.position.set(0, cy, 0);
    plate.castShadow = true;
    det.add(plate);
  }
  // Central bore, time projection chamber and inner tracking barrel.
  cylX(det, 3.15, 13.2, MAT.silver, 0, cy, 0, 40);
  ringX(det, 3.2, 0.18, MAT.steelDark, -6.5, cy, 1, 40);
  ringX(det, 3.2, 0.18, MAT.steelDark, 6.5, cy, 1, 40);
  cylX(det, 2.45, 5.2, std('#2a3138', 0.5, 0.4), 0, cy, 0, 36);
  for (const x of [-2.65, -1.3, 0, 1.3, 2.65]) ringX(det, 2.5, 0.12, MAT.gold, x, cy, 1, 36);
  cylX(det, 0.75, 12.5, MAT.silver, 0, cy, 0, 20);

  // Forward muon arm on +X.
  box(det, 1.5, 11, 11, MAT.steel, 10.6, cy, 0);                     // front absorber
  box(det, 2.0, 0.7, 11.8, MAT.steelDark, 10.6, cy + 5.75, 0);
  box(det, 2.0, 0.7, 11.8, MAT.steelDark, 10.6, cy - 5.75, 0);

  addStation(det, 13.7, 6.4, 8.0, 0.3, MAT.teal, cy);
  addStation(det, 16.6, 7.0, 8.4, 0.3, MAT.tealDark, cy);
  addStation(det, 19.5, 7.4, 8.8, 0.3, MAT.teal, cy);

  // Muon dipole magnet with an open window.
  const dx = 23.6;
  box(det, 4.6, 2.3, 9.6, MAT.red, dx, cy + 4.3, 0);
  box(det, 4.6, 2.3, 9.6, MAT.red, dx, cy - 4.3, 0);
  for (const z of [-4.2, 4.2]) box(det, 4.6, 6.3, 1.2, MAT.redDark, dx, cy, z);
  for (const y of [cy + 2.95, cy - 2.95]) box(det, 5.0, 0.55, 8.6, MAT.copper, dx, y, 0);
  for (const z of [-3.9, 3.9]) {
    box(det, 4.2, 6.0, 1.2, MAT.steelDark, dx, 3.0, z);
    box(det, 5.5, 0.5, 2.0, MAT.concrete, dx, 0.25, z);
  }

  addStation(det, 27.3, 8.2, 10.2, 0.34, MAT.tealDark, cy);
  addStation(det, 30.6, 8.8, 10.8, 0.34, MAT.teal, cy);
  addStation(det, 34.2, 9.4, 11.4, 0.36, MAT.blue, cy);
  box(det, 1.2, 9.8, 12.0, MAT.steelDark, 35.4, 0.6 + 4.9, 0);       // final iron wall
  box(det, 2.0, 0.6, 12.8, MAT.concrete, 35.4, 0.3, 0);

  // Support cradles for the solenoid.
  for (const x of [-4.4, 4.4]) {
    box(det, 3.0, 5.2, 10.4, MAT.steelDark, x, 2.6, 0);
    box(det, 4.4, 0.6, 12.0, MAT.concrete, x, 0.3, 0);
  }
  box(det, 11, 1.2, 2.2, MAT.steelDark, 0, 0.6, 0);
}

function buildLhcb(det, cy) {
  // Vertex locator and RICH1.
  cylX(det, 0.7, 1.4, MAT.silver, -6.0, cy, 0, 20);
  ringX(det, 0.74, 0.1, MAT.gold, -6.0, cy, 1, 20);
  addStation(det, -3.6, 3.6, 3.5, 0.28, MAT.blue, cy);

  box(det, 2.6, 4.8, 5.0, MAT.silver, -0.6, cy, 0);
  for (const z of [-2.8, 2.8]) box(det, 2.8, 5.6, 0.32, MAT.frame, -0.6, 5.1, z);
  for (const y of [cy + 2.7, cy - 2.7]) box(det, 2.8, 0.32, 5.9, MAT.frame, -0.6, y, 0);
  for (const x of [-1.86, 0.66]) {
    const g = new THREE.PlaneGeometry(4.9, 4.7);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#63c5d6', roughness: 0.15, metalness: 0.4, emissive: '#0c3944', emissiveIntensity: 0.6, side: THREE.DoubleSide }));
    m.position.set(x, cy, 0);
    m.rotation.y = Math.PI / 2;
    det.add(m);
  }

  // Tracking stations before the magnet.
  addStation(det, 2.2, 4.8, 5.2, 0.28, MAT.teal, cy);
  addStation(det, 4.6, 5.5, 5.9, 0.28, MAT.blue, cy);

  // Warm dipole magnet with an open window and copper coils.
  const dx = 7.9;
  box(det, 4.8, 2.3, 8.6, MAT.steelDark, dx, cy + 3.4, 0);
  box(det, 4.8, 2.3, 8.6, MAT.red, dx, cy - 3.4, 0);
  for (const z of [-3.8, 3.8]) box(det, 4.8, 5.0, 1.15, MAT.redDark, dx, cy, z);
  for (const y of [cy + 2.0, cy - 2.0]) box(det, 5.2, 0.6, 7.6, MAT.copper, dx, y, 0);
  for (const z of [-3.6, 3.6]) {
    box(det, 4.0, 4.5, 1.6, MAT.steelDark, dx, 2.25, z);
    box(det, 5.4, 0.5, 2.4, MAT.concrete, dx, 0.25, z);
  }

  // Tracking stations after the magnet, growing with the acceptance.
  addStation(det, 11.0, 6.2, 6.8, 0.3, MAT.teal, cy);
  addStation(det, 13.2, 6.9, 7.6, 0.3, MAT.blue, cy);
  addStation(det, 15.4, 7.6, 8.4, 0.3, MAT.tealDark, cy);

  // RICH2 vessel.
  box(det, 2.6, 7.4, 8.8, MAT.silver, 18.4, cy, 0);
  for (const x of [17.06, 19.74]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 7.1), new THREE.MeshStandardMaterial({ color: '#63c5d6', roughness: 0.15, metalness: 0.4, emissive: '#0c3944', emissiveIntensity: 0.6, side: THREE.DoubleSide }));
    pane.position.set(x, cy, 0); pane.rotation.y = Math.PI / 2; det.add(pane);
  }
  for (const z of [-4.5, 4.5]) {
    box(det, 2.9, 8.2, 0.4, MAT.frame, 18.4, 4.9, z);
    box(det, 3.2, 0.4, 9.8, MAT.frame, 18.4, 0.2, 0);
  }

  // Calorimeters: ECAL and HCAL.
  box(det, 1.4, 7.8, 8.8, std('#7f8e99', 0.6, 0.4), 22.0, cy, 0);
  for (let i = 0; i < 7; i++) {
    const g = new THREE.BoxGeometry(1.55, 0.26, 8.9);
    const m = new THREE.Mesh(g, MAT.steelDark);
    m.position.set(22.0, cy - 3.3 + i * 1.1, 0);
    det.add(m);
  }
  box(det, 2.0, 8.4, 9.4, std('#5d6a75', 0.6, 0.42), 24.3, cy, 0);
  for (let i = 0; i < 5; i++) {
    const g = new THREE.BoxGeometry(2.15, 0.22, 9.5);
    const m = new THREE.Mesh(g, MAT.yellow);
    m.position.set(24.3, cy - 3.0 + i * 1.5, 0);
    det.add(m);
  }
  for (const x of [22.0, 24.3]) {
    for (const z of [-4.8, 4.8]) box(det, 1.8, 3.4, 0.55, MAT.frame, x, 1.7, z);
  }

  // Muon stations and iron filters.
  addStation(det, 27.4, 8.6, 9.7, 0.34, MAT.orange, cy);
  box(det, 1.2, 9.2, 10.5, MAT.steelDark, 29.2, 4.6, 0);
  box(det, 2.2, 0.6, 11.4, MAT.concrete, 29.2, 0.3, 0);
  addStation(det, 31.2, 9.2, 10.9, 0.36, MAT.blue, cy);
  addStation(det, 34.0, 9.6, 11.4, 0.36, MAT.teal, cy);
  addStation(det, 36.8, 10.0, 11.8, 0.38, MAT.blue, cy);
  addStation(det, 39.6, 10.2, 12.1, 0.4, MAT.tealDark, cy);
}

const BUILDERS = { atlas: buildAtlas, cms: buildCms, alice: buildAlice, lhcb: buildLhcb };

// Camera focal point height / beam height inside each detector, local to the hall floor.
const DET = {
  atlas: { cy: 13.2, colX: 0, colHX: 24, colHZ: 13, labelX: 0, topY: 27 },
  cms: { cy: 11.8, colX: 0, colHX: 12.2, colHZ: 8.1, labelX: 0, topY: 22.5 },
  alice: { cy: 11.8, colX: 12.5, colHX: 26.5, colHZ: 9.2, labelX: 12.5, topY: 24 },
  lhcb: { cy: 8.8, colX: 16.5, colHX: 26.5, colHZ: 7.4, labelX: 13, topY: 20 },
};

// ---------------------------------------------------------------------------
// Hall shell, crane, props and ramp
// ---------------------------------------------------------------------------

function buildHallShell(root, exp, spec, pickables, colliders, tex, rng) {
  const accent = exp.accent;

  // Floor slab, textured with painted markings for this experiment.
  const floorTex = hallFloorTexture(exp, rng);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.93, metalness: 0.02 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(97.6, 76.7), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.025, -0.65);
  floor.receiveShadow = true;
  floor.name = `floor-${exp.id}`;
  root.add(floor);
  pickables.push(floor);

  // Walls.
  const wallMat = (rx, ry) => {
    const t = TEX.concrete.clone();
    t.needsUpdate = true;
    t.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({ map: t, color: '#d6d2c6', roughness: 0.95, metalness: 0.02 });
  };
  const wallBack = box(root, 97.6, HALL_BACK_H, 1.4, wallMat(8, 2), 0, HALL_BACK_H / 2, -HALL_HALF_Z - 0.7);
  wallBack.name = 'hallBackWall';
  for (const s of [-1, 1]) {
    box(root, 1.4, HALL_SIDE_H, HALL_HALF_Z * 2 + 1.4, wallMat(7, 1.4), s * (HALL_HALF_X + 0.7), HALL_SIDE_H / 2, 0);
    // Coping and hazard band on top of the side walls.
    box(root, 2.0, 0.24, HALL_HALF_Z * 2 + 1.8, MAT.yellow, s * (HALL_HALF_X + 0.7), HALL_SIDE_H + 0.12, 0);
  }
  box(root, 98.2, 0.26, 2.0, MAT.yellow, 0, HALL_BACK_H + 0.13, -HALL_HALF_Z - 0.7);
  // Pilasters on the outer face of the back wall, visible from the overview.
  for (let x = -44; x <= 44; x += 11) {
    box(root, 1.3, HALL_BACK_H + 0.6, 0.55, std('#c3bfb3', 0.03, 0.95), x, (HALL_BACK_H + 0.6) / 2, -HALL_HALF_Z - 1.65);
  }
  box(root, 98.6, 0.5, 0.7, std('#bdb9ad', 0.03, 0.95), 0, HALL_BACK_H - 3.0, -HALL_HALF_Z - 1.65);

  // Hazard tape along the wall bases.
  const hzMat = new THREE.MeshStandardMaterial({ map: TEX.hazard, roughness: 0.75, metalness: 0.1 });
  const backStrip = new THREE.Mesh(new THREE.PlaneGeometry(95.5, 1.15), hzMat);
  backStrip.position.set(0, 1.15, -HALL_HALF_Z + 0.02);
  root.add(backStrip);
  for (const s of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(HALL_HALF_Z * 2 - 2.0, 1.15), hzMat);
    strip.position.set(s * (HALL_HALF_X - 0.02), 1.15, 0);
    strip.rotation.y = -s * Math.PI / 2;
    root.add(strip);
  }

  // Large hall sign on the back wall.
  const signTex = hallSignTexture(exp);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.5, roughness: 0.6, metalness: 0.1 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(38, 8.6), signMat);
  sign.position.set(spec.labelX, 14.2, -HALL_HALF_Z + 0.05);
  root.add(sign);
  box(root, 39.1, 0.24, 0.33, MAT.steelDark, spec.labelX, 18.6, -HALL_HALF_Z - 0.02);
  box(root, 39.1, 0.24, 0.33, MAT.steelDark, spec.labelX, 9.8, -HALL_HALF_Z - 0.02);

  // Beam pipes lining up with the tunnel level.
  const beamY = TUNNEL_Y - HALL_FLOOR_Y;
  for (const [dz, color] of [[-0.22, '#7fe6ff'], [0.22, '#ffb14d']]) {
    const g = new THREE.CylinderGeometry(0.16, 0.16, 75.6, 8);
    g.rotateZ(Math.PI / 2);
    const pipe = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    pipe.position.set(0, beamY, dz);
    root.add(pipe);
  }

  // Overhead travelling crane on four tall columns.
  const gantryY = spec.topY + 5.4;
  const craneMat = std('#a8843d', 0.2, 0.6, { emissive: '#1f1304', emissiveIntensity: 0.1 });
  const colX = HALL_HALF_X - 3.4, colZ = HALL_HALF_Z - 7.5;
  for (const x of [-colX, colX]) {
    for (const z of [-colZ, colZ]) {
      box(root, 0.56, gantryY, 0.56, craneMat, x, gantryY / 2, z);
      box(root, 1.6, 0.45, 1.6, MAT.steelDark, x, 0.225, z);
    }
  }
  for (const z of [-colZ, colZ]) {
    box(root, colX * 2, 0.56, 0.5, craneMat, 0, gantryY - 0.28, z);
  }
  const craneX = exp.id === 'atlas' ? 15 : exp.id === 'cms' ? -9 : exp.id === 'alice' ? 7 : -8;
  const craneZ = exp.id === 'alice' ? -6 : 6;
  box(root, 0.8, 0.72, colZ * 2, craneMat, craneX, gantryY + 0.15, 0);
  box(root, 1.9, 1.05, 2.3, MAT.steelDark, craneX, gantryY + 0.9, craneZ);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 8.5, 6), MAT.steelDark);
  cable.position.set(craneX, gantryY - 3.9, craneZ);
  root.add(cable);
  box(root, 0.7, 0.6, 0.7, MAT.steelDark, craneX, gantryY - 8.3, craneZ);
  box(root, 0.3, 0.8, 0.3, MAT.yellow, craneX, gantryY - 9.0, craneZ);

  // Ramp down from the service apron into the hall pit.
  {
    const z0 = HALL_HALF_Z, z1 = RAMP_END;
    const y0 = 0.02, y1 = -HALL_FLOOR_Y + (-99.85);
    const g = new THREE.BufferGeometry();
    const v = new Float32Array([
      -RAMP_HALF, y0, RAMP_LOCAL_Z0, RAMP_HALF, y0, RAMP_LOCAL_Z0,
      -RAMP_HALF, y1, z1, RAMP_HALF, y1, z1,
    ]);
    const uv = new Float32Array([0, 0, 3, 0, 0, 3, 3, 3]);
    g.setAttribute('position', new THREE.BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    g.computeVertexNormals();
    const stepTex = TEX.concrete.clone();
    stepTex.needsUpdate = true;
    stepTex.repeat.set(3, 4);
    const ramp = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: stepTex, color: '#c7c3b8', roughness: 0.95, side: THREE.DoubleSide }));
    ramp.receiveShadow = true;
    ramp.name = `ramp-${exp.id}`;
    root.add(ramp);
    pickables.push(ramp);

    // Low kerbs and handrails along both ramp edges.
    for (const s of [-1, 1]) {
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, Math.hypot(z1 - z0, y1 - y0)), MAT.steelDark);
      kerb.position.set(s * (RAMP_HALF + 0.22), (y0 + y1) / 2 + 0.3, (z0 + z1) / 2);
      kerb.rotation.x = Math.atan2(y1 - y0, z1 - z0);
      kerb.castShadow = true;
      root.add(kerb);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, Math.hypot(z1 - z0, y1 - y0)), MAT.yellow);
      rail.position.set(s * (RAMP_HALF + 0.25), (y0 + y1) / 2 + 1.45, (z0 + z1) / 2);
      rail.rotation.x = Math.atan2(y1 - y0, z1 - z0);
      root.add(rail);
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const pz = lerp(z0, z1, t), py = lerp(y0, y1, t);
        box(root, 0.1, 1.25, 0.1, MAT.yellow, s * (RAMP_HALF + 0.25), py + 0.82, pz);
      }
    }
    // A yellow portal frame marks the hall threshold, rising above the apron.
    const apronLocalY = y1; // apron height relative to the pit floor
    for (const s of [-1, 1]) {
      box(root, 0.7, 9.4, 1.0, MAT.yellow, s * (RAMP_HALF + 0.55), apronLocalY + 4.7, HALL_HALF_Z + 0.35);
    }
    box(root, RAMP_HALF * 2 + 2.3, 0.7, 1.0, MAT.yellow, 0, apronLocalY + 9.75, HALL_HALF_Z + 0.35);

    // Front-edge safety railings left and right of the ramp.
    for (const s of [-1, 1]) {
      const xc = s * ((HALL_HALF_X + RAMP_HALF) / 2 + 0.5);
      const len = HALL_HALF_X - RAMP_HALF - 2;
      const yBase = -HALL_FLOOR_Y - 99.85; // apron height relative to the pit floor
      box(root, len, 0.1, 0.1, MAT.yellow, xc, yBase + 1.12, HALL_HALF_Z + 0.28);
      box(root, len, 0.07, 0.07, MAT.yellow, xc, yBase + 0.62, HALL_HALF_Z + 0.28);
      for (let i = 0; i <= 8; i++) {
        const xx = s * (RAMP_HALF + 1 + i * (len / 8));
        box(root, 0.08, 1.2, 0.08, MAT.yellow, xx, yBase + 0.6, HALL_HALF_Z + 0.28);
      }
    }
  }
}

function addHallProps(root, exp, rand) {
  const contA = new THREE.MeshStandardMaterial({ map: containerTexture('#2f7d8c'), roughness: 0.6, metalness: 0.3 });
  const contB = new THREE.MeshStandardMaterial({ map: containerTexture('#c56d3c'), roughness: 0.6, metalness: 0.3 });
  const contG = new THREE.MeshStandardMaterial({ map: containerTexture('#6b7480'), roughness: 0.6, metalness: 0.3 });

  // Left-side container yard.
  const lx = -40.5;
  const c1 = box(root, 2.6, 2.7, 6.2, contB, lx, 1.35, 27.0);
  c1.name = 'forecourtContainer';
  box(root, 2.6, 2.7, 6.2, contA, lx - 0.2, 4.06, 27.2);
  box(root, 2.6, 2.7, 6.2, contG, lx + 3.4, 1.35, 30.4);
  box(root, 2.6, 2.7, 6.2, contA, lx + 6.6, 1.35, 27.0);

  // Right-side site cabin, cable reels and pallets.
  box(root, 4.6, 3.0, 3.4, std('#ddd9ce', 0.1, 0.8), 36.5, 1.5, 32.8);
  box(root, 4.9, 0.25, 3.7, std('#6e777e', 0.4, 0.5), 36.5, 3.12, 32.8);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.2), new THREE.MeshBasicMaterial({ color: '#7fc2d8' }));
  glass.position.set(36.0, 1.95, 31.08); glass.rotation.y = Math.PI; root.add(glass);
  const doorM = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.15), std('#3a4a56', 0.3, 0.5));
  doorM.position.set(37.85, 1.08, 31.08); doorM.rotation.y = Math.PI; root.add(doorM);

  for (const [rx, rz] of [[41.2, 19.4], [42.3, 24.2]]) {
    const reel = new THREE.Group();
    reel.position.set(rx, 2.2, rz);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.1, 24), std('#2c3034', 0.2, 0.8));
    core.rotation.z = Math.PI / 2; core.castShadow = true; reel.add(core);
    for (const sx of [-1.08, 1.08]) {
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.16, 28), std('#b88753', 0.05, 0.85));
      flange.rotation.z = Math.PI / 2; flange.position.x = sx; flange.castShadow = true; reel.add(flange);
    }
    root.add(reel);
  }

  // Pallets and crates near the containers.
  for (let i = 0; i < 7; i++) {
    const w = 1.2 + rand() * 1.4, h = 0.8 + rand() * 0.9, d = 1.2 + rand() * 1.2;
    const px = -42 + rand() * 11, pz = 32.4 + rand() * 3.4;
    box(root, w, h, d, std(['#9d7f57', '#7d8a93', '#c8a25e'][i % 3], 0.1, 0.85), px, h / 2, pz);
  }
  // Work lights on tripods around the forecourt.
  for (const [tx, tz] of [[-33.5, 35.2], [24.2, 35.6], [10.5, 17.0]]) {
    box(root, 0.12, 3.1, 0.12, MAT.steelDark, tx, 1.55, tz);
    box(root, 0.95, 0.55, 0.3, MAT.yellow, tx, 3.25, tz);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), new THREE.MeshBasicMaterial({ color: '#fff2cf' }));
    lens.position.set(tx, 3.25, tz + 0.16); root.add(lens);
  }
  // A safety barrier line along the apron side of the ramp mouth.
  for (let i = 0; i < 12; i++) {
    if (i === 4 || i === 5 || i === 6 || i === 7) continue;
    const bx = -29.7 + i * 5.4;
    box(root, 2.6, 0.95, 0.35, std(i % 2 ? '#e2b13d' : '#d8d4c8', 0.1, 0.7), bx, 0.48, HALL_HALF_Z + 8.2);
  }
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

export function buildDetectors(scene, colliders) {
  const group = new THREE.Group();
  group.name = 'detectors';
  const pickables = [];
  const anchors = [];
  const halls = {};

  const rng = mulberry32(424242);
  TEX.hazard = hazardTexture();

  for (const exp of EXPERIMENTS) {
    const spec = DET[exp.id];
    const frame = frameAt(exp.angle);
    const root = new THREE.Group();
    root.name = `hall-${exp.id}`;
    root.position.set(Math.cos(exp.angle) * RING_R, HALL_FLOOR_Y, Math.sin(exp.angle) * RING_R);
    root.rotation.y = frame.yaw;
    group.add(root);

    buildHallShell(root, exp, spec, pickables, colliders, null, rng);

    const det = new THREE.Group();
    det.name = `detector-${exp.id}`;
    BUILDERS[exp.id](det, spec.cy);
    root.add(det);

    addHallProps(root, exp, rng);

    // Catwalks along the detector.
    if (exp.id === 'atlas') {
      addCatwalk(root, -16, 16, 13.9, 9.6, 1);
      addCatwalk(root, -16, 16, -13.9, 9.6, -1);
    } else if (exp.id === 'cms') {
      addCatwalk(root, -8.5, 8.5, 9.9, 7.9, 1);
      addCatwalk(root, -8.5, 8.5, -9.9, 7.9, -1);
    } else if (exp.id === 'alice') {
      addCatwalk(root, -9.5, 9.5, 10.0, 6.9, 1);
    } else {
      addCatwalk(root, -6, 12, -8.6, 5.6, -1);
    }

    // Invisible pick proxy: clicking a detector drops the person at its viewing spot.
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(exp.detHX * 2 + 4, spec.colHX * 2 + 2), spec.topY + 3, Math.max(exp.detHZ * 2 + 4, spec.colHZ * 2 + 2)),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 })
    );
    proxy.position.set(spec.colX, (spec.topY + 3) / 2, 0);
    proxy.userData.anchor = exp.id;
    proxy.name = `pick-${exp.id}`;
    root.add(proxy);
    pickables.push(proxy);

    // World-space colliders.
    const yaw = frame.yaw;
    const addCol = (lx, lz, hx, hz, minY, maxY) => {
      const p = localToWorld(exp.angle, lx, lz, RING_R, 0);
      colliders.push({ cx: p.x, cz: p.z, yaw, hx, hz, minY, maxY });
    };
    addCol(0, -HALL_HALF_Z - 0.7, HALL_HALF_X + 1.2, 0.9, -200, HALL_FLOOR_Y + 40);
    addCol(-(HALL_HALF_X + 0.7), 0, 0.9, HALL_HALF_Z + 1.2, -200, HALL_FLOOR_Y + 40);
    addCol(HALL_HALF_X + 0.7, 0, 0.9, HALL_HALF_Z + 1.2, -200, HALL_FLOOR_Y + 40);
    addCol(spec.colX, 0, spec.colHX, spec.colHZ, -200, HALL_FLOOR_Y + 45);
    // Front-edge railings either side of the ramp.
    for (const s of [-1, 1]) {
      addCol(s * ((HALL_HALF_X + RAMP_HALF) / 2 + 0.6), HALL_HALF_Z + 0.3, (HALL_HALF_X - RAMP_HALF) / 2 - 0.8, 0.42, HALL_FLOOR_Y - 2, -97.5);
      addCol(s * (RAMP_HALF + 0.35), (HALL_HALF_Z + RAMP_END) / 2 + 0.1, 0.35, (RAMP_END - HALL_HALF_Z) / 2 - 0.6, HALL_FLOOR_Y - 2, -96.5);
    }
    // Forecourt containers / cabin block the walker.
    addCol(-39, 28.8, 5.8, 5.8, HALL_FLOOR_Y - 2, HALL_FLOOR_Y + 8);
    addCol(36.5, 32.8, 2.5, 1.9, HALL_FLOOR_Y - 2, HALL_FLOOR_Y + 5);

    // Labels and camera-facing reference points.
    const labelPos = localToWorld(exp.angle, spec.labelX, 0, RING_R, HALL_FLOOR_Y + spec.topY + 7.5);
    anchors.push({ id: exp.id, exp, pos: labelPos, spec });
    halls[exp.id] = { root, det, spec };
  }

  scene.add(group);
  return { group, pickables, anchors, halls, DET };
}
