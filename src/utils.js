// Small maths, geometry and canvas-texture helpers shared by the scene modules.

import * as THREE from 'three';
import { RING_R } from './config.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic value noise and fbm, used for terrain and surface scatter.
export function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x, z, octaves = 5) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * freq + i * 17.13, z * freq - i * 9.71);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// --- Ring-aligned frames ---------------------------------------------------
// Local +X points along the beam direction (increasing angle), local +Z points
// inward toward the centre of the ring so hall fronts face the middle.

export function frameAt(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    T: new THREE.Vector3(-s, 0, c),
    Z: new THREE.Vector3(-c, 0, -s),
    R: new THREE.Vector3(c, 0, s),
    yaw: -(angle + Math.PI / 2),
  };
}

export function ringPos(angle, radius = RING_R, y = 0) {
  return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
}

export function localToWorld(angle, lx, lz, radius = RING_R, y = 0) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return new THREE.Vector3(radius * c - s * lx - c * lz, y, radius * s + c * lx - s * lz);
}

export function worldToLocal(angle, x, z, radius = RING_R) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const dx = x - radius * c, dz = z - radius * s;
  return { x: -s * dx + c * dz, z: -c * dx - s * dz };
}

// Yaw (camera rotation.y) that makes a first-person camera look from a to b in XZ.
export function yawTo(ax, az, bx, bz) {
  return Math.atan2(-(bx - ax), -(bz - az));
}

// --- Canvas textures --------------------------------------------------------

export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = opts.wrapS || THREE.ClampToEdgeWrapping;
  tex.wrapT = opts.wrapT || THREE.ClampToEdgeWrapping;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.anisotropy = 8;
  return tex;
}

export function noiseFill(ctx, w, h, base, amp, rng, block = 2) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y += block) {
    for (let x = 0; x < w; x += block) {
      const n = (rng() - 0.5) * amp;
      for (let yy = y; yy < Math.min(y + block, h); yy++) {
        for (let xx = x; xx < Math.min(x + block, w); xx++) {
          const i = (yy * w + xx) * 4;
          d[i] = clamp(d[i] + n, 0, 255);
          d[i + 1] = clamp(d[i + 1] + n, 0, 255);
          d[i + 2] = clamp(d[i + 2] + n, 0, 255);
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

// Procedural textures used across the cutaway.
export const TEX = {};

export function buildSharedTextures() {
  const rng = mulberry32(1337);

  // Grass / meadow grain. Kept light so vertex colours drive the macro look.
  TEX.grass = canvasTexture(512, 512, (ctx, w, h) => {
    noiseFill(ctx, w, h, '#d9dcd2', 34, rng, 2);
    for (let i = 0; i < 2600; i++) {
      const x = rng() * w, y = rng() * h;
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(20,40,12,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - 0.5) * 3, y - 2 - rng() * 4);
      ctx.stroke();
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });

  // Rock strata for the trench walls: horizontal beds plus fractures.
  TEX.rock = canvasTexture(1024, 512, (ctx, w, h) => {
    noiseFill(ctx, w, h, '#b9ad9a', 26, rng, 3);
    const bands = [
      [0.0, '#3c3a38'], [0.10, '#6e6558'], [0.22, '#9a8b74'], [0.36, '#b8a486'],
      [0.50, '#8f7f6a'], [0.62, '#a9977e'], [0.74, '#736a5c'], [0.84, '#8b7a63'], [0.93, '#5c5144'],
    ];
    for (let y = 0; y < h; y++) {
      const t = y / h;
      let band = bands[0];
      for (const b of bands) if (t >= b[0]) band = b;
      ctx.fillStyle = band[1];
      ctx.globalAlpha = 0.55;
      ctx.fillRect(0, y, w, 2);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 90; i++) {
      const y = rng() * h;
      ctx.strokeStyle = rng() > 0.4 ? 'rgba(28,22,18,0.36)' : 'rgba(238,228,210,0.20)';
      ctx.lineWidth = 1 + rng() * 2.5;
      ctx.beginPath();
      for (let x = -20; x <= w + 20; x += 36) {
        const yy = y + Math.sin(x * 0.011 + i) * 8 + (rng() - 0.5) * 5;
        if (x === -20) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 70; i++) {
      const x = rng() * w, y0 = rng() * h, len = 30 + rng() * 120;
      ctx.strokeStyle = 'rgba(25,20,16,0.28)';
      ctx.lineWidth = 1 + rng();
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x + (rng() - 0.5) * 26, y0 + len);
      ctx.stroke();
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: [160, 2] });

  // Concrete with formwork seams and tie holes, tiled on hall walls.
  TEX.concrete = canvasTexture(512, 512, (ctx, w, h) => {
    noiseFill(ctx, w, h, '#b9b6ae', 18, rng, 2);
    ctx.strokeStyle = 'rgba(55,52,48,0.30)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 128) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 128) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(40,38,35,0.35)';
    for (let y = 64; y < h; y += 128) {
      for (let x = 64; x < w; x += 128) {
        ctx.beginPath(); ctx.arc(x - 44, y, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x + 44, y, 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    for (let i = 0; i < 14; i++) {
      const x = rng() * w, y = rng() * h, l = 80 + rng() * 200;
      const g = ctx.createLinearGradient(x, y, x, y + l);
      g.addColorStop(0, 'rgba(40,36,30,0.20)'); g.addColorStop(1, 'rgba(40,36,30,0)');
      ctx.fillStyle = g; ctx.fillRect(x, y, 3 + rng() * 4, l);
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });

  // Gravel for the trench floor.
  TEX.gravel = canvasTexture(512, 512, (ctx, w, h) => {
    noiseFill(ctx, w, h, '#948d80', 42, rng, 2);
    for (let i = 0; i < 4200; i++) {
      const x = rng() * w, y = rng() * h, r = 1 + rng() * 2.6;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(55,50,44,0.32)' : 'rgba(214,205,188,0.28)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: [270, 9] });

  // Service apron: concrete slabs with expansion joints and safety edge lines.
  TEX.service = canvasTexture(512, 256, (ctx, w, h) => {
    noiseFill(ctx, w, h, '#a6a29a', 15, rng, 2);
    ctx.strokeStyle = 'rgba(52,50,46,0.45)';
    ctx.lineWidth = 3;
    for (let x = 0; x <= w; x += 128) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 128) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(240,190,60,0.85)';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(0, 15); ctx.lineTo(w, 15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, h - 15); ctx.lineTo(w, h - 15); ctx.stroke();
    for (let i = 0; i < 18; i++) {
      const x = rng() * w, y = rng() * h, l = 40 + rng() * 120;
      const g = ctx.createLinearGradient(x, y, x, y + l);
      g.addColorStop(0, 'rgba(30,28,25,0.22)'); g.addColorStop(1, 'rgba(30,28,25,0)');
      ctx.fillStyle = g; ctx.fillRect(x, y, 3 + rng() * 5, l);
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });

  // Tarmac with a broken centre line for surface roads.
  TEX.road = canvasTexture(256, 128, (ctx, w, h) => {
    noiseFill(ctx, w, h, '#4d4f52', 22, rng, 2);
    ctx.fillStyle = 'rgba(235,235,225,0.88)';
    ctx.fillRect(0, h / 2 - 3, w * 0.55, 6);
    ctx.fillStyle = 'rgba(235,235,225,0.55)';
    ctx.fillRect(0, 7, w, 3);
    ctx.fillRect(0, h - 10, w, 3);
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });

  // Brushed/painted metal micro-texture for detector bodies.
  TEX.metal = canvasTexture(256, 256, (ctx, w, h) => {
    noiseFill(ctx, w, h, '#d8dadd', 10, rng, 2);
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = `rgba(${rng() > 0.5 ? '255,255,255' : '20,24,30'},${0.03 + rng() * 0.06})`;
      ctx.fillRect(0, y, w, 1);
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: [2, 2] });
}
