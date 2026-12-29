// Application shell: scene assembly, navigation modes, click-to-drop, HUD.

import './style.css';
import * as THREE from 'three';
import {
  TAU, RING_R, RING_CIRC, TRENCH_HALF, HALL_FLOOR_Y, HALL_HALF_X, HALL_HALF_Z,
  RAMP_HALF, RAMP_END, SPS, PS, PSB, EXPERIMENTS, ACCESS_POINTS, INJECTOR_INFO, SOURCES,
} from './config.js';
import {
  buildSharedTextures, TEX, clamp, lerp, damp, easeInOutCubic, wrapAngle, yawTo,
  localToWorld, worldToLocal,
} from './utils.js';
import { buildTerrain, groundHeightAt, SUN_DIR, PAD_Y } from './terrain.js';
import { buildRing } from './ring.js';
import { buildDetectors } from './detectors.js';
import { createPerson, createDropMarker, EYE_HEIGHT } from './avatar.js';
import { mergeStatic } from './merge.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const R_IN = RING_R - TRENCH_HALF;
const R_OUT = RING_R + TRENCH_HALF;
const EXP_BY_ID = Object.fromEntries(EXPERIMENTS.map((e) => [e.id, e]));
const ACC_BY_POINT = Object.fromEntries(ACCESS_POINTS.map((a) => [a.point, a]));
const QP = new URLSearchParams(window.location.search);
const FOV = { overview: Number(QP.get('fov')) || 43, street: 68, drone: 70 };
const OVERVIEW_DEFAULT = {
  target: [Number(QP.get('tx')) || 0, QP.has('ty') ? Number(QP.get('ty')) : -45, 0],
  dist: Number(QP.get('dist')) || 11800,
  az: QP.has('az') ? Number(QP.get('az')) : -0.82,
  el: QP.has('el') ? Number(QP.get('el')) : 0.68,
};

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

let renderer, scene, camera, sun, sunTarget, terrain, ring, det, detSpecs;
let colliders = [], pickables = [];
let personGroup, markerGroup, dummyCam;
let raycaster;
const ndc = new THREE.Vector2();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
let W = 1, H = 1;
let minimapCtx = null;
const MAP_EXT = 5000;
let mapScale = 1, mapCx = 0, mapCy = 0;

const $ = (sel) => document.querySelector(sel);
const dom = {};

const S = {
  mode: 'overview',
  transition: null,
  orbit: makeOrbit(),
  street: { pos: new THREE.Vector3(), yaw: 0, pitch: 0, vel: new THREE.Vector3(), bob: 0, bobPhase: 0 },
  drone: { pos: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 60, vel: new THREE.Vector3(), initialized: false },
  person: { exists: false, pos: new THREE.Vector3(), yaw: 0, markerAge: 0 },
  keys: new Set(),
  helpOpen: false,
  infoId: null,
  hoverPick: null,
  toastTimer: 0,
  telemetryT: 0,
  minimapT: 0,
  time: 0,
};

const joy = { x: 0, y: 0, up: false, down: false, active: false, id: null };
let drag = null;
let clockLast = 0;

function fitDist(base) {
  // Narrow portrait screens need a longer camera to keep the whole ring in view.
  const asp = W / H;
  return base * clamp(0.88 / asp, 1, 2.05);
}

function makeOrbit() {
  return {
    target: new THREE.Vector3(...OVERVIEW_DEFAULT.target),
    dist: fitDist(OVERVIEW_DEFAULT.dist),
    az: OVERVIEW_DEFAULT.az,
    el: OVERVIEW_DEFAULT.el,
  };
}

function eulerQuat(pitch, yaw) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
}

function easeOutBounce(x) {
  const n1 = 7.5625, d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) { x -= 1.5 / d1; return n1 * x * x + 0.75; }
  if (x < 2.5 / d1) { x -= 2.25 / d1; return n1 * x * x + 0.9375; }
  x -= 2.625 / d1;
  return n1 * x * x + 0.984375;
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

boot();

async function boot() {
  try {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1800))]);
    init();
  } catch (err) {
    console.error(err);
    const loading = $('#loading');
    loading.classList.add('error');
    $('#loaderSub').textContent = 'Could not start the 3D view.\n' + (err && err.message ? err.message : String(err));
  }
}

function init() {
  for (const id of [
    'scene', 'labels', 'telemMode', 'telemMain', 'telemRead', 'info', 'infoClose', 'infoEyebrow', 'infoName',
    'infoBlurb', 'infoFacts', 'infoActions', 'minimap', 'mapReadout', 'hintbar', 'dropCursor', 'toast', 'help',
    'helpBtn', 'helpClose', 'helpLinks', 'loading', 'minimapCard', 'joystick', 'joyBase', 'joyKnob', 'joyUp', 'joyDown',
  ]) {
    dom[id] = document.getElementById(id);
  }
  dom.dropText = dom.dropCursor.querySelector('.dc-text');
  dom.modeBtns = [...document.querySelectorAll('.mode-btn')];
  dom.places = [...document.querySelectorAll('.place')];

  const canvas = dom.scene;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.background = new THREE.Color('#cfd8df');
  camera = new THREE.PerspectiveCamera(FOV.overview, 1, 0.08, 50000);
  dummyCam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  raycaster = new THREE.Raycaster();

  // Image-based fill from a neutral studio room: it lifts shadowed metals and
  // concrete inside the halls without flattening the landscape in direct sun.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  // Lighting.
  const hemi = new THREE.HemisphereLight('#dfeeff', '#8b8171', 1.3);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight('#c9d8e6', 0.2);
  scene.add(ambient);
  sun = new THREE.DirectionalLight('#fff0d6', 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -175;
  sun.shadow.camera.right = 175;
  sun.shadow.camera.top = 175;
  sun.shadow.camera.bottom = -175;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 900;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.55;
  sunTarget = new THREE.Object3D();
  scene.add(sunTarget);
  sun.target = sunTarget;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#9fc7ec', 0.3);
  fill.position.set(0.45, 0.55, 0.72);
  scene.add(fill);

  // Build the world.
  buildSharedTextures();
  terrain = buildTerrain(scene);
  ring = buildRing(scene);
  colliders = [...ring.colliders];
  det = buildDetectors(scene, colliders);
  detSpecs = det.DET;
  pickables = [...terrain.pickables, ...ring.pickables, ...det.pickables];

  // Collapse static geometry by material before adding anything animated.
  mergeStatic(scene, new Set([...pickables, terrain.sky]));

  // Dropped person and marker.
  personGroup = createPerson();
  personGroup.visible = false;
  scene.add(personGroup);
  markerGroup = createDropMarker();
  markerGroup.visible = false;
  scene.add(markerGroup);

  buildHelpLinks();
  bindUI(canvas);
  onResize();
  window.addEventListener('resize', onResize);

  // Start in the overview.
  resetOrbit();
  applyOrbitCamera();
  refreshModeUI();
  updateTelemetry(true);
  updateSun();
  update(0);
  renderFrame();
  updateMinimap(true);

  // First frame is painted; lift the loading screen.
  requestAnimationFrame(() => {
    dom.loading.classList.add('done');
    setTimeout(() => { dom.loading.style.display = 'none'; }, 800);
  });

  clockLast = performance.now();
  requestAnimationFrame(loop);

  installDebugApi(canvas);
}

// ---------------------------------------------------------------------------
// UI wiring
// ---------------------------------------------------------------------------

function bindUI(canvas) {
  dom.modeBtns.forEach((b) => b.addEventListener('click', () => switchMode(b.dataset.mode)));
  dom.places.forEach((b) => b.addEventListener('click', () => onPlaceClick(b.dataset.place)));
  dom.helpBtn.addEventListener('click', toggleHelp);
  dom.helpClose.addEventListener('click', closeHelp);
  dom.help.addEventListener('pointerdown', (e) => { if (e.target === dom.help) closeHelp(); });
  dom.infoClose.addEventListener('click', closeInfo);
  dom.info.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-info-action]');
    if (!btn) return;
    const act = btn.dataset.infoAction;
    if (S.transition) return;
    if (act === 'stand' && S.infoId && EXP_BY_ID[S.infoId]) dropToPick({ kind: 'anchor', exp: EXP_BY_ID[S.infoId] });
    else if (act === 'above' && S.infoId && EXP_BY_ID[S.infoId]) gotoAbove(S.infoId);
    else if (act === 'injectors') gotoInjectors();
  });

  const map = dom.minimap;
  minimapCtx = map.getContext('2d');
  map.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (S.transition) return;
    const rect = map.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * map.width;
    const my = ((e.clientY - rect.top) / rect.height) * map.height;
    const wx = (mx - mapCx) / mapScale;
    const wz = (my - mapCy) / mapScale;
    dropOnGround(wx, wz);
  });

  // Canvas navigation.
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', () => { if (!drag) hideDropCursor(); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (e) => S.keys.delete(e.code));
  window.addEventListener('blur', () => { S.keys.clear(); drag = null; document.body.classList.remove('is-dragging'); });

  setupJoystick();
}

function buildHelpLinks() {
  dom.helpLinks.innerHTML = SOURCES.map(([org, title, url]) =>
    `<a href="${url}" target="_blank" rel="noopener">${org}: ${title} ↗</a>`
  ).join('');
}

function refreshModeUI() {
  dom.modeBtns.forEach((b) => {
    const on = b.dataset.mode === S.mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.body.dataset.mode = S.mode;
  dom.places.forEach((b) => b.classList.toggle('active', b.dataset.place === S.infoId));
  const hints = {
    overview: [
      ['Drag', 'Orbit'], ['Shift', 'Pan'], ['Wheel', 'Zoom'], ['Click', 'Drop person'], ['H', 'Help'],
    ],
    street: [
      ['Drag', 'Look'], ['WASD', 'Walk'], ['Shift', 'Run'], ['Click', 'Teleport'], ['H', 'Help'],
    ],
    drone: [
      ['Drag', 'Look'], ['WASD', 'Fly'], ['E', 'Up'], ['Q', 'Down'], ['Shift', 'Boost'], ['Click', 'Drop person'],
    ],
  };
  dom.hintbar.innerHTML = hints[S.mode].map(([k, label], i) =>
    `${i ? '<span class="hint-sep"></span>' : ''}<span class="hint-item"><kbd>${k}</kbd>${label}</span>`
  ).join('');
}

function onPlaceClick(place) {
  if (S.transition) return;
  if (place === 'injectors') { gotoInjectors(); return; }
  if (EXP_BY_ID[place]) dropToPick({ kind: 'anchor', exp: EXP_BY_ID[place] });
}

function updatePlaceHighlight() {
  dom.places.forEach((b) => b.classList.toggle('active', b.dataset.place === S.infoId));
}

// ---------------------------------------------------------------------------
// Info panel
// ---------------------------------------------------------------------------

function showInfo(id) {
  let d;
  if (id === 'injectors') {
    d = {
      accent: '#ffb24d', eyebrow: INJECTOR_INFO.eyebrow, name: INJECTOR_INFO.name, blurb: INJECTOR_INFO.blurb,
      facts: INJECTOR_INFO.facts, actions: [{ label: 'Fly to injectors', action: 'injectors', primary: true }],
    };
  } else {
    const exp = EXP_BY_ID[id];
    if (!exp) return;
    d = {
      accent: exp.accent,
      eyebrow: exp.pointName.toUpperCase(),
      name: exp.name,
      blurb: exp.blurb,
      facts: exp.facts,
      actions: [
        { label: 'Stand here', action: 'stand', primary: true },
        { label: 'View from above', action: 'above' },
      ],
    };
  }
  S.infoId = id;
  dom.info.style.setProperty('--accent', d.accent);
  dom.infoEyebrow.textContent = d.eyebrow;
  dom.infoName.textContent = d.name;
  dom.infoBlurb.textContent = d.blurb;
  dom.infoFacts.innerHTML = d.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  dom.infoActions.innerHTML = d.actions.map((a) =>
    `<button type="button" class="btn${a.primary ? ' primary' : ''}" data-info-action="${a.action}">${a.label}</button>`
  ).join('');
  dom.info.hidden = false;
  document.body.classList.add('has-info');
  updatePlaceHighlight();
  // Restart the entrance animation.
  dom.info.style.animation = 'none';
  void dom.info.offsetWidth;
  dom.info.style.animation = '';
}

function closeInfo() {
  S.infoId = null;
  dom.info.hidden = true;
  document.body.classList.remove('has-info');
  updatePlaceHighlight();
}

function toggleHelp() {
  if (S.helpOpen) closeHelp(); else openHelp();
}
function openHelp() {
  S.helpOpen = true;
  dom.help.hidden = false;
  S.keys.clear();
  hideDropCursor();
}
function closeHelp() {
  S.helpOpen = false;
  dom.help.hidden = true;
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------

function showToast(text) {
  dom.toast.textContent = text;
  dom.toast.classList.add('show');
  clearTimeout(S.toastTimer);
  S.toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 2600);
}

// ---------------------------------------------------------------------------
// Picking and drop targets
// ---------------------------------------------------------------------------

function setRay(clientX, clientY) {
  const rect = dom.scene.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
}

function pickAt(clientX, clientY) {
  setRay(clientX, clientY);
  const hits = raycaster.intersectObjects(pickables, false);
  if (!hits.length) return null;
  const hit = hits[0];
  const anchor = hit.object.userData && hit.object.userData.anchor;
  if (anchor && EXP_BY_ID[anchor]) {
    return { kind: 'anchor', anchor, exp: EXP_BY_ID[anchor], point: hit.point.clone() };
  }
  const p = hit.point;
  const targetPos = new THREE.Vector3(p.x, groundHeightAt(p.x, p.z), p.z);
  const look = autoLook(targetPos);
  return { kind: 'ground', point: p.clone(), targetPos, look, anchor: look.anchor || null };
}

function expSpot(exp) {
  const pos = localToWorld(exp.angle, exp.spot.x, exp.spot.z, RING_R, HALL_FLOOR_Y);
  const look = localToWorld(exp.angle, exp.look.x, exp.look.z, RING_R, HALL_FLOOR_Y + exp.look.y);
  return { pos, look, yaw: yawTo(pos.x, pos.z, look.x, look.z) };
}

function autoLook(pos) {
  // Inside a hall or on its ramp: face the detector.
  for (const exp of EXPERIMENTS) {
    const l = worldToLocal(exp.angle, pos.x, pos.z);
    if (Math.abs(l.x) < HALL_HALF_X - 1 && l.z > -HALL_HALF_Z && l.z < RAMP_END) {
      const target = localToWorld(exp.angle, 0, 0, RING_R, HALL_FLOOR_Y + detSpecs[exp.id].cy * 0.7);
      return { x: target.x, z: target.z, anchor: exp.id };
    }
  }
  // Standing by an injector ring: face its centre.
  const dSPS = Math.hypot(pos.x - SPS.x, pos.z - SPS.z);
  if (Math.abs(dSPS - SPS.r) < 40) return { x: SPS.x, z: SPS.z };
  const dPS = Math.hypot(pos.x - PS.x, pos.z - PS.z);
  if (Math.abs(dPS - PS.r) < 22) return { x: PS.x, z: PS.z };
  // Otherwise keep looking the way the camera was already pointing, across the drop point.
  const dx = pos.x - camera.position.x, dz = pos.z - camera.position.z;
  const l = Math.hypot(dx, dz);
  if (l > 0.5) return { x: pos.x + dx, z: pos.z + dz };
  return { x: pos.x, z: pos.z - 1 };
}

function dropToPick(pick) {
  if (!pick || S.transition) return;
  if (pick.kind === 'anchor') {
    const sp = expSpot(pick.exp);
    finishDrop(sp.pos, sp.yaw, pick.exp.id);
  } else {
    const pos = pick.targetPos.clone();
    const look = pick.look;
    finishDrop(pos, yawTo(pos.x, pos.z, look.x, look.z), pick.anchor || null);
  }
}

function dropOnGround(wx, wz) {
  if (S.transition) return;
  if (Math.hypot(wx, wz) > 11000) return;
  const pos = new THREE.Vector3(wx, groundHeightAt(wx, wz), wz);
  const look = autoLook(pos);
  finishDrop(pos, yawTo(pos.x, pos.z, look.x, look.z), look.anchor || null);
}

function finishDrop(pos, yaw, anchor) {
  hideDropCursor();
  // Push out of buildings / walls if the click landed inside one.
  resolveColliders(pos, 0.55);
  clampTrenchZone(pos);
  resolveColliders(pos, 0.55);
  pos.y = groundHeightAt(pos.x, pos.z);

  S.person.exists = true;
  S.person.pos.copy(pos);
  S.person.yaw = yaw;
  S.person.markerAge = 0;

  personGroup.position.copy(pos);
  personGroup.rotation.y = yaw;
  personGroup.visible = true;
  markerGroup.position.set(pos.x, pos.y + 0.03, pos.z);
  markerGroup.visible = true;

  S.street.pos.copy(pos);
  S.street.yaw = yaw;
  S.street.pitch = 0;
  S.street.vel.set(0, 0, 0);
  S.street.bobPhase = 0;

  const eye = new THREE.Vector3(pos.x, pos.y + EYE_HEIGHT, pos.z);
  const dist = camera.position.distanceTo(eye);
  const dur = clamp(0.62 + dist / 14000, 0.62, 1.38);
  beginTransition({
    toPos: eye, toQuat: eulerQuat(0, yaw), toFov: FOV.street, mode: 'street', dur, drop: true,
  });

  if (anchor && EXP_BY_ID[anchor]) showInfo(anchor);
  else if (S.infoId) closeInfo();

  const label = anchor && EXP_BY_ID[anchor]
    ? `${EXP_BY_ID[anchor].name} · ${EXP_BY_ID[anchor].pointName}`
    : locationName(pos);
  showToast(`Drop at ${label}`);
}

function updateHover(clientX, clientY) {
  if (S.transition || S.helpOpen) { hideDropCursor(); return; }
  const pick = pickAt(clientX, clientY);
  S.hoverPick = pick;
  if (!pick) {
    hideDropCursor();
    dom.scene.style.cursor = 'grab';
    return;
  }
  dom.scene.style.cursor = 'none';
  dom.dropCursor.classList.add('on');
  dom.dropText.textContent = pick.kind === 'anchor' ? `Stand at ${pick.exp.name}` : (pick.anchor ? `Drop at ${EXP_BY_ID[pick.anchor].name}` : 'Drop person');
  dom.dropCursor.style.transform = `translate3d(${clientX + 18}px, ${clientY + 18}px, 0)`;
}

function hideDropCursor() {
  if (!dom.dropCursor) return;
  dom.dropCursor.classList.remove('on');
  if (dom.scene) dom.scene.style.cursor = 'grab';
}

// ---------------------------------------------------------------------------
// Collision helpers
// ---------------------------------------------------------------------------

function resolveColliders(p, radius) {
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const c of colliders) {
      if (p.y < c.minY || p.y > c.maxY) continue;
      const dx = p.x - c.cx, dz = p.z - c.cz;
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      let lx = dx * cs - dz * sn;
      let lz = dx * sn + dz * cs;
      const ex = c.hx + radius, ez = c.hz + radius;
      if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
        const px = ex - Math.abs(lx), pz = ez - Math.abs(lz);
        if (px < pz) lx = (lx >= 0 ? 1 : -1) * ex;
        else lz = (lz >= 0 ? 1 : -1) * ez;
        p.x = c.cx + lx * cs + lz * sn;
        p.z = c.cz - lx * sn + lz * cs;
        moved = true;
      }
    }
    if (!moved) break;
  }
}

function clampTrenchZone(p) {
  const r = Math.hypot(p.x, p.z) || 0.001;
  if (p.y < -20) {
    const lo = R_IN + 1.0, hi = R_OUT - 1.0;
    if (r < lo) { p.x *= lo / r; p.z *= lo / r; }
    else if (r > hi) { p.x *= hi / r; p.z *= hi / r; }
  } else {
    if (r < RING_R && r > R_IN - 1.0) { const k = (R_IN - 1.0) / r; p.x *= k; p.z *= k; }
    else if (r >= RING_R && r < R_OUT + 1.0) { const k = (R_OUT + 1.0) / r; p.x *= k; p.z *= k; }
  }
}

function clampDronePos(p) {
  let r = Math.hypot(p.x, p.z);
  if (r > 11500) { p.x *= 11500 / r; p.z *= 11500 / r; r = 11500; }
  const g = groundHeightAt(p.x, p.z);
  p.y = clamp(p.y, Math.max(g + 0.75, -600), 4600);
}

// ---------------------------------------------------------------------------
// Mode switching and camera transitions
// ---------------------------------------------------------------------------

function orbitPose(orbit) {
  const ce = Math.cos(orbit.el);
  const pos = new THREE.Vector3(
    orbit.target.x + orbit.dist * ce * Math.cos(orbit.az),
    orbit.target.y + orbit.dist * Math.sin(orbit.el),
    orbit.target.z + orbit.dist * ce * Math.sin(orbit.az),
  );
  dummyCam.position.copy(pos);
  dummyCam.up.set(0, 1, 0);
  dummyCam.lookAt(orbit.target);
  return { pos, quat: dummyCam.quaternion.clone() };
}

function resetOrbit() {
  S.orbit = makeOrbit();
}

function applyOrbitCamera() {
  const { pos } = orbitPose(S.orbit);
  camera.position.copy(pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(S.orbit.target);
  if (Math.abs(camera.fov - FOV.overview) > 0.001) {
    camera.fov = FOV.overview;
    camera.updateProjectionMatrix();
  }
}

function beginTransition(opts) {
  S.keys.clear();
  joy.x = joy.y = 0; joy.up = joy.down = false; joy.active = false;
  resetJoyKnob();
  hideDropCursor();
  drag = null;
  S.dragging = false;
  document.body.classList.remove('is-dragging');
  S.transition = {
    t: 0,
    dur: opts.dur || 1,
    fromPos: camera.position.clone(),
    fromQuat: camera.quaternion.clone(),
    fromFov: camera.fov,
    toPos: opts.toPos.clone(),
    toQuat: opts.toQuat.clone(),
    toFov: opts.toFov,
    mode: opts.mode,
    drop: !!opts.drop,
  };
  S.mode = opts.mode;
  if (S.mode === 'drone') {
    S.drone.vel.set(0, 0, 0);
    S.drone.initialized = true;
  }
  refreshModeUI();
  updateTelemetry(true);
}

function switchMode(mode) {
  if (S.transition) return;
  if (mode === S.mode) return;
  if (mode === 'overview') {
    resetOrbit();
    const { pos, quat } = orbitPose(S.orbit);
    beginTransition({ toPos: pos, toQuat: quat, toFov: FOV.overview, mode: 'overview', dur: 1.0 });
    closeInfo();
    showToast('Overview');
  } else if (mode === 'street') {
    if (!S.person.exists) {
      dropToPick({ kind: 'anchor', exp: EXP_BY_ID.atlas });
      return;
    }
    const p = S.person.pos;
    S.street.pos.copy(p);
    S.street.yaw = S.person.yaw;
    S.street.pitch = 0;
    S.street.vel.set(0, 0, 0);
    beginTransition({
      toPos: new THREE.Vector3(p.x, p.y + EYE_HEIGHT, p.z),
      toQuat: eulerQuat(0, S.person.yaw), toFov: FOV.street, mode: 'street', dur: 1.0,
    });
    const anchor = autoLook(p).anchor;
    if (anchor) showInfo(anchor);
    showToast(`Street · ${locationName(p)}`);
  } else if (mode === 'drone') {
    if (S.mode === 'overview' && !S.drone.initialized) {
      // First flight: start above the ATLAS hall, looking down into the cutaway.
      const pos = localToWorld(0, 58, 108, RING_R, -2);
      const target = localToWorld(0, 0, 0, RING_R, HALL_FLOOR_Y + detSpecs.atlas.cy + 2);
      const dir = new THREE.Vector3().subVectors(target, pos).normalize();
      S.drone.pos.copy(pos);
      S.drone.yaw = Math.atan2(-dir.x, -dir.z);
      S.drone.pitch = Math.asin(clamp(dir.y, -1.2, 1.2));
      S.drone.speed = 55;
      S.drone.vel.set(0, 0, 0);
      clampDronePos(S.drone.pos);
    } else if (S.mode === 'street') {
      const fx = -Math.sin(S.street.yaw), fz = -Math.cos(S.street.yaw);
      S.drone.pos.set(S.street.pos.x - fx * 11, S.street.pos.y + EYE_HEIGHT + 9.5, S.street.pos.z - fz * 11);
      clampDronePos(S.drone.pos);
      S.drone.yaw = S.street.yaw;
      S.drone.pitch = -0.36;
      S.drone.speed = 38;
      S.drone.vel.set(0, 0, 0);
    }
    beginTransition({
      toPos: S.drone.pos, toQuat: eulerQuat(S.drone.pitch, S.drone.yaw), toFov: FOV.drone, mode: 'drone', dur: 1.0,
    });
    showToast('Drone POV');
  }
}

function flyDroneTo(pos, target, fov = FOV.drone, dur = 1.05, speed = null) {
  if (S.transition) return;
  clampDronePos(pos);
  const dir = new THREE.Vector3().subVectors(target, pos).normalize();
  S.drone.pos.copy(pos);
  S.drone.yaw = Math.atan2(-dir.x, -dir.z);
  S.drone.pitch = Math.asin(clamp(dir.y, -1.35, 1.35));
  S.drone.vel.set(0, 0, 0);
  if (speed != null) S.drone.speed = speed;
  beginTransition({
    toPos: pos, toQuat: eulerQuat(S.drone.pitch, S.drone.yaw), toFov: fov, mode: 'drone', dur,
  });
}

function gotoAbove(expId) {
  if (S.transition) return;
  const exp = EXP_BY_ID[expId];
  if (!exp) return;
  const spec = detSpecs[expId];
  const target = localToWorld(exp.angle, spec.labelX * 0.5, 0, RING_R, HALL_FLOOR_Y + spec.cy + 2);
  const pos = localToWorld(exp.angle, spec.labelX * 0.5 + 22, 64, RING_R, HALL_FLOOR_Y + spec.topY + 56);
  flyDroneTo(pos, target, 64, 1.08, 42);
  showToast(`Above ${exp.name}`);
}

function gotoInjectors() {
  if (S.transition) return;
  const target = new THREE.Vector3(SPS.x, 24, SPS.z);
  const pos = new THREE.Vector3(SPS.x + 1350, 470, SPS.z + 1250);
  flyDroneTo(pos, target, 68, 1.15, 80);
  showInfo('injectors');
  showToast('Drone · injector complex');
}

// ---------------------------------------------------------------------------
// Input: pointer, wheel, keys
// ---------------------------------------------------------------------------

function onPointerDown(e) {
  if (S.transition || S.helpOpen) return;
  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
  if (drag) return;
  dom.scene.setPointerCapture(e.pointerId);
  drag = {
    id: e.pointerId, x0: e.clientX, y0: e.clientY, lastX: e.clientX, lastY: e.clientY,
    button: e.button, moved: false, t0: performance.now(), type: e.pointerType,
  };
  hideDropCursor();
}

function onPointerMove(e) {
  if (drag && e.pointerId === drag.id) {
    const dx = e.clientX - drag.lastX, dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX; drag.lastY = e.clientY;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 4) {
      drag.moved = true;
      S.dragging = true;
      document.body.classList.add('is-dragging');
    }
    if (drag.moved) applyLook(dx, dy, drag.button, e.shiftKey);
    return;
  }
  if (e.pointerType === 'mouse' && !S.helpOpen) updateHover(e.clientX, e.clientY);
}

function onPointerUp(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  S.dragging = false;
  document.body.classList.remove('is-dragging');
  try { dom.scene.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  // A click is any press that did not drag, however long the press lasted.
  // (Slow frames and touch screens can delay pointerup well past a short tap.)
  if (!d.moved && d.button === 0 && !S.transition && !S.helpOpen) {
    const pick = pickAt(e.clientX, e.clientY);
    if (pick) dropToPick(pick);
  }
  if (e.pointerType === 'mouse' && !S.transition) updateHover(e.clientX, e.clientY);
}

function onPointerCancel(e) {
  if (drag && e.pointerId === drag.id) {
    drag = null;
    S.dragging = false;
    document.body.classList.remove('is-dragging');
  }
}

function applyLook(dx, dy, button, shift) {
  if (S.mode === 'overview') {
    if (button === 2 || shift) panOrbit(dx, dy);
    else {
      S.orbit.az -= dx * 0.0042;
      S.orbit.el = clamp(S.orbit.el - dy * 0.0042, 0.1, 1.42);
    }
  } else if (S.mode === 'street') {
    S.street.yaw -= dx * 0.0026;
    S.street.pitch = clamp(S.street.pitch - dy * 0.0026, -1.3, 1.3);
  } else {
    S.drone.yaw -= dx * 0.0025;
    S.drone.pitch = clamp(S.drone.pitch - dy * 0.0025, -1.5, 1.5);
  }
}

function panOrbit(dx, dy) {
  const o = S.orbit;
  const fx = -Math.cos(o.az), fz = -Math.sin(o.az);   // horizontal view direction
  const rx = Math.sin(o.az), rz = -Math.cos(o.az);    // screen right
  const scale = o.dist * 0.00105;
  o.target.x += (-dx * rx + dy * fx) * scale;
  o.target.z += (-dx * rz + dy * fz) * scale;
  const rr = Math.hypot(o.target.x, o.target.z);
  if (rr > 7500) { o.target.x *= 7500 / rr; o.target.z *= 7500 / rr; }
}

function onWheel(e) {
  e.preventDefault();
  if (S.transition || S.helpOpen) return;
  if (S.mode === 'overview') {
    S.orbit.dist = clamp(S.orbit.dist * Math.exp(e.deltaY * 0.00085), 650, 17500);
  } else if (S.mode === 'drone') {
    S.drone.speed = clamp(S.drone.speed * Math.exp(-e.deltaY * 0.0012), 8, 400);
    updateTelemetry(true);
  }
}

function onKeyDown(e) {
  if (e.code === 'KeyH' || (e.shiftKey && e.code === 'Slash')) {
    e.preventDefault();
    if (!e.repeat) toggleHelp();
    return;
  }
  if (S.helpOpen) {
    if (e.code === 'Escape') closeHelp();
    return;
  }
  if (e.code === 'Escape') {
    if (S.infoId) closeInfo();
    else if (dom.help && !dom.help.hidden) closeHelp();
    return;
  }
  if (e.code === 'Digit1' || e.code === 'Numpad1') { switchMode('overview'); return; }
  if (e.code === 'Digit2' || e.code === 'Numpad2') { switchMode('street'); return; }
  if (e.code === 'Digit3' || e.code === 'Numpad3') { switchMode('drone'); return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  S.keys.add(e.code);
}

function updateHoverAfterUi() {
  // Labels and HUD sit over the canvas, so any hover cursor must be cleared when they are entered.
  hideDropCursor();
}

// ---------------------------------------------------------------------------
// Touch joystick (coarse pointers)
// ---------------------------------------------------------------------------

function setupJoystick() {
  const base = dom.joyBase, knob = dom.joyKnob;
  if (!base) return;
  const radius = 38;
  const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  const move = (e) => {
    if (!joy.active || e.pointerId !== joy.id) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > radius) { dx *= radius / len; dy *= radius / len; }
    joy.x = dx / radius; joy.y = dy / radius;
    setKnob(dx, dy);
  };
  base.addEventListener('pointerdown', (e) => {
    if (S.transition) return;
    e.preventDefault();
    joy.active = true; joy.id = e.pointerId;
    base.setPointerCapture(e.pointerId);
    move(e);
  });
  base.addEventListener('pointermove', move);
  const end = (e) => {
    if (e.pointerId !== joy.id) return;
    joy.active = false; joy.x = 0; joy.y = 0; joy.id = null;
    setKnob(0, 0);
    try { base.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  base.addEventListener('pointerup', end);
  base.addEventListener('pointercancel', end);
  const hold = (el, prop) => {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); joy[prop] = true; el.setPointerCapture(e.pointerId); });
    const off = () => { joy[prop] = false; };
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('lostpointercapture', off);
  };
  hold(dom.joyUp, 'up');
  hold(dom.joyDown, 'down');
  base.addEventListener('contextmenu', (e) => e.preventDefault());
}

function resetJoyKnob() {
  if (dom.joyKnob) dom.joyKnob.style.transform = 'translate(0px, 0px)';
}

// ---------------------------------------------------------------------------
// Frame update
// ---------------------------------------------------------------------------

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (now - clockLast) / 1000));
  clockLast = now;
  S.time += dt;
  update(dt);
  updateLabels();
  updateTelemetry(false, dt);
  updateMinimap(false, dt);
  renderFrame();
}

function renderFrame() {
  renderer.render(scene, camera);
}

function update(dt) {
  if (S.transition) {
    const tr = S.transition;
    tr.t = Math.min(1, tr.t + dt / tr.dur);
    const k = easeInOutCubic(tr.t);
    camera.position.lerpVectors(tr.fromPos, tr.toPos, k);
    camera.quaternion.slerpQuaternions(tr.fromQuat, tr.toQuat, k);
    camera.fov = lerp(tr.fromFov, tr.toFov, k);
    camera.updateProjectionMatrix();
    if (tr.drop && S.person.exists) {
      const ft = clamp(tr.t / 0.68, 0, 1);
      const drop = 1 - easeOutBounce(ft);
      personGroup.position.set(S.person.pos.x, S.person.pos.y + 24 * drop, S.person.pos.z);
      personGroup.rotation.set(0, S.person.yaw, 0);
    }
    if (tr.t >= 1) {
      S.transition = null;
      camera.fov = tr.toFov;
      camera.updateProjectionMatrix();
      if (S.mode === 'street') personGroup.visible = false;
    }
  } else if (S.mode === 'overview') {
    applyOrbitCamera();
  } else if (S.mode === 'street') {
    updateStreet(dt);
  } else {
    updateDrone(dt);
  }

  // Person, marker and their small landing effects.
  if (S.person.exists) {
    const midDrop = S.transition && S.transition.drop;
    if (S.mode === 'street' && !S.transition) {
      personGroup.visible = false;
    } else {
      personGroup.visible = true;
      if (!midDrop) {
        personGroup.position.copy(S.person.pos);
        personGroup.rotation.set(0, S.person.yaw, 0);
      }
    }
    markerGroup.visible = true;
    markerGroup.position.set(S.person.pos.x, S.person.pos.y + 0.03, S.person.pos.z);
    S.person.markerAge += dt;
    const age = S.person.markerAge;
    const kick = Math.exp(-age * 4.0);
    const md = markerGroup.userData;
    md.ring.scale.setScalar(1 + kick * 1.5 + 0.03 * Math.sin(age * 2.2));
    md.ringMat.opacity = 0.72 + 0.22 * Math.sin(age * 2.2);
    md.halo.scale.setScalar(1 + kick * 2.2);
    md.haloMat.opacity = 0.18 + 0.22 * kick + 0.06 * Math.sin(age * 2.2 + 1.0);
    md.beamMat.opacity = 0.24 + 0.07 * Math.sin(age * 1.8) + 0.2 * kick;
  } else {
    personGroup.visible = false;
    markerGroup.visible = false;
  }

  terrain.sky.position.copy(camera.position);
  updateSun();
}

function updateStreet(dt) {
  const k = S.keys;
  let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
  let s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  f = clamp(f - joy.y, -1, 1);
  s = clamp(s + joy.x, -1, 1);
  const len = Math.hypot(f, s);
  if (len > 1) { f /= len; s /= len; }
  const sprint = k.has('ShiftLeft') || k.has('ShiftRight');
  const targetSpeed = (sprint ? 8.4 : 3.5) * (f < -0.05 ? 0.68 : 1);
  const sy = Math.sin(S.street.yaw), cy = Math.cos(S.street.yaw);
  const wx = (-sy * f + cy * s) * targetSpeed;
  const wz = (-cy * f - sy * s) * targetSpeed;
  S.street.vel.x = damp(S.street.vel.x, wx, 11, dt);
  S.street.vel.z = damp(S.street.vel.z, wz, 11, dt);

  const p = S.street.pos;
  p.x += S.street.vel.x * dt;
  p.z += S.street.vel.z * dt;
  clampTrenchZone(p);
  resolveColliders(p, 0.42);
  clampTrenchZone(p);
  // Smooth vertical changes over ramps and small steps.
  p.y = damp(p.y, groundHeightAt(p.x, p.z), 16, dt);

  const spd = Math.hypot(S.street.vel.x, S.street.vel.z);
  S.street.bobPhase += spd * dt * 2.05;
  const bobAmp = clamp(spd / 6.5, 0, 1) * 0.028 + clamp(spd / 8.4, 0, 1) * 0.012;
  const bob = Math.sin(S.street.bobPhase * 2) * bobAmp;

  camera.position.set(p.x, p.y + EYE_HEIGHT + bob, p.z);
  camera.rotation.set(S.street.pitch, S.street.yaw, 0, 'YXZ');
  if (Math.abs(camera.fov - FOV.street) > 0.001) {
    camera.fov = FOV.street;
    camera.updateProjectionMatrix();
  }
}

function updateDrone(dt) {
  const k = S.keys;
  let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
  let s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  let u = (k.has('KeyE') || k.has('Space') ? 1 : 0) - (k.has('KeyQ') || k.has('KeyC') ? 1 : 0);
  f = clamp(f - joy.y, -1, 1);
  s = clamp(s + joy.x, -1, 1);
  u = clamp(u + (joy.up ? 1 : 0) - (joy.down ? 1 : 0), -1, 1);
  const len = Math.hypot(f, s);
  if (len > 1) { f /= len; s /= len; }
  const boost = (k.has('ShiftLeft') || k.has('ShiftRight')) ? 3.3 : 1;
  const spd = S.drone.speed * boost;
  const sy = Math.sin(S.drone.yaw), cy = Math.cos(S.drone.yaw);
  const wx = (-sy * f + cy * s) * spd;
  const wz = (-cy * f - sy * s) * spd;
  const wy = u * spd * 0.82;
  S.drone.vel.x = damp(S.drone.vel.x, wx, 5.5, dt);
  S.drone.vel.y = damp(S.drone.vel.y, wy, 5.5, dt);
  S.drone.vel.z = damp(S.drone.vel.z, wz, 5.5, dt);
  S.drone.pos.addScaledVector(S.drone.vel, dt);
  clampDronePos(S.drone.pos);
  camera.position.copy(S.drone.pos);
  camera.rotation.set(S.drone.pitch, S.drone.yaw, 0, 'YXZ');
  if (Math.abs(camera.fov - FOV.drone) > 0.001) {
    camera.fov = FOV.drone;
    camera.updateProjectionMatrix();
  }
}

function updateSun() {
  const focus = tmpV;
  if (S.transition) {
    camera.getWorldDirection(tmpV2);
    focus.copy(S.transition.toPos).addScaledVector(tmpV2, 28);
    if (S.transition.mode === 'overview') focus.set(RING_R - 8, -95, 0);
  } else if (S.mode === 'street') {
    focus.copy(S.street.pos);
    focus.x += -Math.sin(S.street.yaw) * 14;
    focus.z += -Math.cos(S.street.yaw) * 14;
  } else if (S.mode === 'drone') {
    camera.getWorldDirection(tmpV2);
    focus.copy(camera.position).addScaledVector(tmpV2, 48);
  } else {
    focus.set(RING_R - 8, -95, 0);
  }
  sunTarget.position.copy(focus);
  sun.position.copy(focus).addScaledVector(SUN_DIR, 420);
  sunTarget.updateMatrixWorld();
}

// ---------------------------------------------------------------------------
// Labels in screen space
// ---------------------------------------------------------------------------

let labelDefs = [];

function buildLabels() {
  const layer = dom.labels;
  layer.innerHTML = '';
  labelDefs = [];

  const makeLabel = (cls, accent, title, sub, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `glabel ${cls}`;
    if (accent) b.style.setProperty('--accent', accent);
    b.innerHTML = `<span class="g-dot"></span><span class="g-text"><b>${title}</b><i>${sub}</i></span>`;
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    b.addEventListener('pointerenter', () => hideDropCursor());
    layer.appendChild(b);
    return b;
  };

  for (const a of det.anchors) {
    const exp = a.exp;
    const wt = exp.facts.find((f) => f[0] === 'Weight');
    const el = makeLabel('glabel--exp', exp.accent, exp.name, `${exp.pointName.split(',')[0]} · ${wt ? wt[1] : ''}`, () => {
      if (S.transition) return;
      dropToPick({ kind: 'anchor', exp });
    });
    labelDefs.push({ el, kind: 'exp', id: exp.id, pos: a.pos.clone() });
  }

  for (const a of ring.injectorAnchors) {
    let title = '', sub = '', maxD = 4000, overviewMax = 0, minD = 40;
    if (a.id === 'sps') { title = 'SPS'; sub = '6.9 km injector ring'; maxD = 5000; overviewMax = 60000; minD = 90; }
    else if (a.id === 'ps') { title = 'PS'; sub = '628 m · 26 GeV'; maxD = 3600; overviewMax = 0; minD = 45; }
    else { title = 'Linac4'; sub = '160 MeV source'; maxD = 1400; overviewMax = 0; minD = 28; }
    const el = makeLabel('glabel--injector', '#ffb24d', title, sub, () => {
      if (S.transition) return;
      gotoInjectors();
    });
    labelDefs.push({ el, kind: 'injector', id: a.id, pos: a.pos.clone(), maxD, overviewMax, minD });
  }

  const pEl = makeLabel('glabel--person', '#ffb24d', 'Dropped person', 'Click to stand here', () => {
    if (S.transition) return;
    switchMode('street');
  });
  labelDefs.push({ el: pEl, kind: 'person', id: 'person', pos: new THREE.Vector3() });
}

function updateLabels() {
  if (!labelDefs.length) return;
  const camPos = camera.position;

  for (const def of labelDefs) {
    const el = def.el;
    let show = true;
    let pos = def.pos;

    if (def.kind === 'person') {
      if (!S.person.exists || S.mode === 'street') show = false;
      else pos = tmpV.copy(S.person.pos).setY(S.person.pos.y + 2.75);
    } else if (def.kind === 'exp') {
      pos = def.pos;
      const d = camPos.distanceTo(pos);
      if (d < 48) show = false;
      else if (S.mode === 'overview') show = d < 42000;
      else if (S.mode === 'drone') show = d < 10500;
      else if (S.mode === 'street') {
        // In first person only show a detector marker when its hall is not the one you are in.
        const l = worldToLocal(EXP_BY_ID[def.id].angle, S.street.pos.x, S.street.pos.z);
        const inThisHall = Math.abs(l.x) < HALL_HALF_X + 8 && l.z > -HALL_HALF_Z - 8 && l.z < RAMP_END + 6;
        if (inThisHall) show = false;
        else if (d > 1800) show = false;
      }
    } else {
      const d = camPos.distanceTo(pos);
      if (S.mode === 'overview') show = d < def.overviewMax;
      else if (S.mode === 'street') show = d > def.minD && d < 700;
      else show = d > def.minD && d < def.maxD;
      if (S.transition) show = false;
    }

    if (!show) {
      if (el.style.display !== 'none') el.style.display = 'none';
      continue;
    }

    tmpV.copy(pos).project(camera);
    const behind = tmpV.z > 1 || tmpV.z < -1;
    const onScreen = !behind && tmpV.x > -1.25 && tmpV.x < 1.25 && tmpV.y > -1.0 && tmpV.y < 1.02;
    if (!onScreen) {
      if (el.style.display !== 'none') el.style.display = 'none';
      continue;
    }
    el.style.display = 'flex';
    const rawX = (tmpV.x * 0.5 + 0.5) * W;
    const rawY = (-tmpV.y * 0.5 + 0.5) * H;
    const x = clamp(rawX, 82, W - 82);
    const y = clamp(rawY, 70, H - 54);
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    el.style.opacity = '1';
  }
}

// ---------------------------------------------------------------------------
// Telemetry and location naming
// ---------------------------------------------------------------------------

function pad3(n) {
  return String(Math.round(n) % 360).padStart(3, '0');
}

function headingOf(fx, fz) {
  return ((Math.atan2(fx, -fz) * 180 / Math.PI) + 360) % 360;
}

function locationName(pos) {
  // Inside the four detector halls or on their ramps.
  for (const exp of EXPERIMENTS) {
    const l = worldToLocal(exp.angle, pos.x, pos.z);
    if (Math.abs(l.x) < HALL_HALF_X + 2 && l.z > -HALL_HALF_Z - 2 && l.z < RAMP_END + 3) {
      return `${exp.name} · ${exp.pointName}`;
    }
  }
  const r = Math.hypot(pos.x, pos.z);
  if (r > R_IN && r < R_OUT) {
    // Near one of the eight access points?
    let best = null, bestD = Infinity;
    for (const ap of ACCESS_POINTS) {
      const l = worldToLocal(ap.angle, pos.x, pos.z);
      const d = Math.hypot(l.x, l.z);
      if (d < bestD) { bestD = d; best = ap; }
    }
    if (best && bestD < 85) return `${best.detail} · ${best.name}`;
    return 'LHC tunnel level';
  }
  if (r <= RING_R) {
    const dSPS = Math.hypot(pos.x - SPS.x, pos.z - SPS.z);
    if (Math.abs(dSPS - SPS.r) < 70) return 'SPS ring · 6.9 km';
    if (dSPS < SPS.r) {
      const dPS = Math.hypot(pos.x - PS.x, pos.z - PS.z);
      if (Math.abs(dPS - PS.r) < 28) return 'PS ring · 628 m';
      if (dPS < PS.r) return 'PS · injector chain';
      return 'Injector complex';
    }
  }
  // Surface compounds / pads.
  if (r > R_OUT) {
    let best = null, bestD = Infinity;
    for (const ap of ACCESS_POINTS) {
      const l = worldToLocal(ap.angle, pos.x, pos.z);
      const off = -l.z;
      if (Math.abs(l.x) < 70 && off > 200 && off < 372) {
        const d = Math.hypot(l.x, off - 280);
        if (d < bestD) { bestD = d; best = ap; }
      }
    }
    if (best) {
      const nm = best.name === 'ATLAS' || best.name === 'ALICE' || best.name === 'CMS' || best.name === 'LHCb'
        ? best.name : best.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
      return `Surface · ${best.detail} · ${nm}`;
    }
    return 'Surface · Haute-Savoie';
  }
  return 'Inner plain';
}

function updateTelemetry(force, dt = 0) {
  if (!force) {
    S.telemetryT -= dt;
    if (S.telemetryT > 0) return;
  }
  S.telemetryT = 0.12;

  const modeNames = { overview: 'Overview', street: 'Street · first person', drone: 'Drone · POV' };
  dom.telemMode.textContent = modeNames[S.mode];
  if (S.transition) {
    dom.telemMain.textContent = S.transition.drop ? 'Dropping person' : 'Moving camera';
    dom.telemRead.textContent = `→ ${S.transition.mode}`;
    return;
  }
  const pos = camera.position;
  camera.getWorldDirection(tmpV2);
  const heading = pad3(headingOf(tmpV2.x, tmpV2.z));
  dom.telemMain.textContent = locationName(S.mode === 'street' ? S.street.pos : pos);

  if (S.mode === 'overview') {
    dom.telemRead.textContent = '26,659 m ring · 100 m deep · 8 access points';
  } else if (S.mode === 'street') {
    const spd = Math.hypot(S.street.vel.x, S.street.vel.z);
    dom.telemRead.textContent = `Eye ${EYE_HEIGHT.toFixed(2)} m · ${spd.toFixed(1)} m/s · HDG ${heading}°`;
  } else {
    const agl = Math.max(0, camera.position.y - groundHeightAt(camera.position.x, camera.position.z));
    const spd = S.drone.vel.length();
    dom.telemRead.textContent = `AGL ${Math.round(agl).toLocaleString('en-US')} m · ${Math.round(spd)} m/s · HDG ${heading}° · cruise ${Math.round(S.drone.speed)} m/s`;
  }
}

// ---------------------------------------------------------------------------
// Minimap
// ---------------------------------------------------------------------------

function updateMinimap(force, dt = 0) {
  if (!minimapCtx) return;
  if (!force) {
    S.minimapT -= dt;
    if (S.minimapT > 0) return;
  }
  S.minimapT = 0.075;

  const ctx = minimapCtx;
  const Wc = dom.minimap.width, Hc = dom.minimap.height;
  mapCx = Wc / 2; mapCy = Hc / 2;
  mapScale = (Wc - 56) / (MAP_EXT * 2);
  const X = (wx) => mapCx + wx * mapScale;
  const Y = (wz) => mapCy + wz * mapScale;

  ctx.clearRect(0, 0, Wc, Hc);
  const bg = ctx.createRadialGradient(mapCx, mapCy, 20, mapCx, mapCy, Wc * 0.72);
  bg.addColorStop(0, '#111e29');
  bg.addColorStop(1, '#070c11');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, Wc, Hc);

  // Grid rings at 2, 4 and 6 km.
  ctx.lineWidth = 1;
  for (const km of [2000, 4000, 6000]) {
    ctx.strokeStyle = 'rgba(160,200,220,0.08)';
    ctx.beginPath();
    ctx.arc(mapCx, mapCy, km * mapScale, 0, TAU);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(160,200,220,0.06)';
  ctx.beginPath(); ctx.moveTo(mapCx, 0); ctx.lineTo(mapCx, Hc); ctx.moveTo(0, mapCy); ctx.lineTo(Wc, mapCy); ctx.stroke();

  // Cutaway trench band.
  ctx.beginPath();
  ctx.arc(mapCx, mapCy, (R_OUT) * mapScale, 0, TAU);
  ctx.arc(mapCx, mapCy, (R_IN) * mapScale, 0, TAU, true);
  ctx.fillStyle = 'rgba(102,214,239,0.075)';
  ctx.fill();

  // LHC tunnel ring.
  ctx.save();
  ctx.shadowColor = 'rgba(102,214,239,0.85)';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = '#6ad8ef';
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.arc(mapCx, mapCy, RING_R * mapScale, 0, TAU); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(8,14,20,0.9)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 7]);
  ctx.beginPath(); ctx.arc(mapCx, mapCy, RING_R * mapScale, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);

  // SPS, PS and PSB injector rings.
  ctx.strokeStyle = 'rgba(246,179,90,0.65)';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(X(SPS.x), Y(SPS.z), SPS.r * mapScale, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(246,179,90,0.75)';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(X(PS.x), Y(PS.z), Math.max(3, PS.r * mapScale), 0, TAU); ctx.stroke();
  ctx.fillStyle = '#f6b35a';
  ctx.beginPath(); ctx.arc(X(PSB.x), Y(PSB.z), 2.4, 0, TAU); ctx.fill();

  // Experiment markers with short codes.
  const codes = { atlas: 'AT', cms: 'CM', alice: 'AL', lhcb: 'LB' };
  ctx.font = '600 20px "JetBrains Mono", "Courier New", monospace';
  ctx.textBaseline = 'middle';
  for (const exp of EXPERIMENTS) {
    const mx = X(Math.cos(exp.angle) * RING_R), my = Y(Math.sin(exp.angle) * RING_R);
    ctx.fillStyle = 'rgba(7,12,17,0.96)';
    ctx.beginPath(); ctx.arc(mx, my, 12, 0, TAU); ctx.fill();
    ctx.fillStyle = exp.accent;
    ctx.beginPath(); ctx.arc(mx, my, 7, 0, TAU); ctx.fill();
    const isInfo = S.infoId === exp.id;
    if (isInfo) {
      ctx.strokeStyle = exp.accent; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(mx, my, 15 + 2.5 * Math.sin(S.time * 3), 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = exp.accent;
    ctx.textAlign = mx > mapCx ? 'right' : 'left';
    const off = mx > mapCx ? -17 : 17;
    ctx.fillText(codes[exp.id], mx + off, my + 1);
  }

  // Dropped person.
  if (S.person.exists) {
    const px = X(S.person.pos.x), py = Y(S.person.pos.z);
    const pulse = (S.time * 0.6) % 1;
    ctx.strokeStyle = `rgba(246,179,90,${0.55 * (1 - pulse)})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, 8 + pulse * 24, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#f6b35a';
    ctx.beginPath(); ctx.arc(px, py, 7.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fbf8f1'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(px, py, 7.5, 0, TAU); ctx.stroke();
  }

  // Camera marker and heading arrow.
  camera.getWorldDirection(tmpV2);
  let fx = tmpV2.x, fz = tmpV2.z;
  const fl = Math.hypot(fx, fz) || 1;
  fx /= fl; fz /= fl;
  let cxp = X(camera.position.x), cyp = Y(camera.position.z);
  if (S.mode === 'overview' || Math.hypot(camera.position.x, camera.position.z) > MAP_EXT - 150) {
    const edge = (Wc - 44) / 2;
    cxp = clamp(cxp, mapCx - edge, mapCx + edge);
    cyp = clamp(cyp, mapCy - edge, mapCy + edge);
  }
  const ang = Math.atan2(fz, fx) + Math.PI / 2;
  ctx.save();
  ctx.translate(cxp, cyp);
  ctx.rotate(ang);
  // Heading cone.
  ctx.fillStyle = 'rgba(243,239,229,0.13)';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 48, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); ctx.closePath(); ctx.fill();
  // Arrow.
  ctx.fillStyle = '#fbf8f1';
  ctx.strokeStyle = 'rgba(7,12,17,0.9)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(10, 11); ctx.lineTo(0, 5); ctx.lineTo(-10, 11); ctx.closePath();
  ctx.stroke(); ctx.fill();
  ctx.restore();

  // North marker and scale.
  ctx.font = '600 17px "JetBrains Mono", "Courier New", monospace';
  ctx.fillStyle = 'rgba(243,239,229,0.55)';
  ctx.textAlign = 'right'; ctx.textBaseline = 'top';
  ctx.fillText('N ↑', Wc - 18, 14);
  const bar = 2000 * mapScale;
  ctx.strokeStyle = 'rgba(243,239,229,0.6)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(18, Hc - 20); ctx.lineTo(18 + bar, Hc - 20); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(18, Hc - 26); ctx.lineTo(18, Hc - 14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(18 + bar, Hc - 26); ctx.lineTo(18 + bar, Hc - 14); ctx.stroke();
  ctx.font = '500 15px "JetBrains Mono", "Courier New", monospace';
  ctx.fillStyle = 'rgba(243,239,229,0.55)';
  ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText('2 km', 26 + bar, Hc - 24);

  dom.mapReadout.textContent = S.person.exists
    ? `R ${(Math.hypot(S.person.pos.x, S.person.pos.z) / 1000).toFixed(2)} km`
    : 'R 4.24 km';
}

// ---------------------------------------------------------------------------
// Resize
// ---------------------------------------------------------------------------

function onResize() {
  W = window.innerWidth;
  H = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  if (S.mode === 'overview' && !S.transition) {
    S.orbit.dist = fitDist(OVERVIEW_DEFAULT.dist);
  }
}

// ---------------------------------------------------------------------------
// Debug and test hooks
// ---------------------------------------------------------------------------

function installDebugApi(canvas) {
  window.__lhc = {
    state: S,
    camera,
    scene,
    renderer,
    get transition() { return S.transition; },
    expScreen(id) {
      const a = det.anchors.find((x) => x.id === id);
      if (!a) return null;
      tmpV.copy(a.pos).project(camera);
      return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, ndcZ: tmpV.z };
    },
    posScreen(x, y, z) {
      tmpV.set(x, y, z).project(camera);
      return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, ndcZ: tmpV.z };
    },
    groundHeightAt,
    locationName,
    dropToExperiment(id) { if (EXP_BY_ID[id]) dropToPick({ kind: 'anchor', exp: EXP_BY_ID[id] }); },
    dropOnGround,
    gotoAbove,
    gotoInjectors,
    switchMode,
    showInfo,
    closeInfo,
    refreshLabels() { buildLabels(); },
    info: () => ({ id: S.infoId, hidden: dom.info.hidden, name: dom.infoName.textContent }),
    telemetry: () => ({ mode: dom.telemMode.textContent, main: dom.telemMain.textContent, read: dom.telemRead.textContent }),
    counts: () => ({
      pickables: pickables.length, colliders: colliders.length, labels: labelDefs.length,
      calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      errors: window.__errors.slice(),
    }),
    pickAt,
    // Test helpers that trigger transitions instantly.
    finishTransitionNow() { if (S.transition) { S.transition.t = 1; } },
  };
  buildLabels();
}

// Silence unused warnings for helpers kept for future tuning.
void [PAD_Y, RAMP_HALF, ACC_BY_POINT, TEX, wrapAngle, updateHoverAfterUi];
