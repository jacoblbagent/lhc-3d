// Shared constants, real-world figures, and site layout.
// World axes: +X east, +Z south, +Y up. The LHC ring is centred on the origin.

export const TAU = Math.PI * 2;

export const RING_CIRC = 26659;                       // metres, CERN figure
export const RING_R = RING_CIRC / TAU;                // ~4243.4 m
export const LHC_DEPTH = 100;                         // metres underground
export const TRENCH_HALF = 140;                       // half-width of the cutaway trench
export const TUNNEL_R = 2.1;                          // visual radius of the tunnel envelope
export const TUNNEL_Y = -LHC_DEPTH + 1.25 + TUNNEL_R; // tunnel centre height
export const FLOOR_Y = -LHC_DEPTH;
export const SERVICE_Y = -99.85;
// Detector halls sit in an 8.4 m pit so their beam axis lines up with the tunnel.
export const HALL_FLOOR_Y = -108.2;
export const HALL_HALF_X = 48;
export const HALL_HALF_Z = 38;
export const HALL_BACK_H = 20;
export const HALL_SIDE_H = 12.5;
export const RAMP_HALF = 8;
export const RAMP_END = 58;
export const SERVICE_HALF = 42;                       // concrete apron half-width inside the trench

// Injector complex: shown schematically on the inner plain.
export const SPS = { x: -650, z: 450, r: 6900 / TAU };
export const PS = { x: -100, z: 380, r: 100 };        // 628 m circumference
export const PSB = { x: -48, z: 350, r: 25 };         // 157 m circumference

export const EXPERIMENTS = [
  {
    id: 'atlas',
    name: 'ATLAS',
    point: 1,
    pointName: 'Point 1, Meyrin',
    angle: 0,
    accent: '#f6b35a',
    role: 'General-purpose detector',
    blurb: 'Probes the Higgs boson, top quarks, and possible physics beyond the Standard Model. Built around a huge air-core toroid magnet system.',
    facts: [['Length', '46 m'], ['Diameter', '25 m'], ['Weight', '7,000 t'], ['Depth', '100 m']],
    detHX: 24,
    detHZ: 13,
    topY: 27,
    spot: { x: 13, z: 30 },
    look: { x: 0, y: 12, z: 0 },
  },
  {
    id: 'alice',
    name: 'ALICE',
    point: 2,
    pointName: 'Point 2, Saint-Genis-Pouilly',
    angle: Math.PI / 4,
    accent: '#ffc857',
    role: 'Heavy-ion experiment',
    blurb: 'Recreates and studies the quark-gluon plasma, a state of matter that existed microseconds after the Big Bang, using lead-ion collisions.',
    facts: [['Length', '26 m'], ['Diameter', '16 m'], ['Weight', '10,000 t'], ['Depth', '100 m']],
    detHX: 22,
    detHZ: 9,
    topY: 26,
    spot: { x: -12, z: 26 },
    look: { x: 2, y: 10, z: 0 },
  },
  {
    id: 'cms',
    name: 'CMS',
    point: 5,
    pointName: 'Point 5, Cessy',
    angle: Math.PI,
    accent: '#ff6b52',
    role: 'General-purpose detector',
    blurb: 'A compact detector with a superconducting solenoid wrapped in a red iron return yoke. Co-discovered the Higgs boson in 2012.',
    facts: [['Length', '21 m'], ['Diameter', '15 m'], ['Weight', '14,000 t'], ['Depth', '100 m']],
    detHX: 12,
    detHZ: 8,
    topY: 24,
    spot: { x: 8, z: 25 },
    look: { x: 0, y: 10, z: 0 },
  },
  {
    id: 'lhcb',
    name: 'LHCb',
    point: 8,
    pointName: 'Point 8, Ferney-Voltaire',
    angle: TAU - Math.PI / 4,
    accent: '#62d4e3',
    role: 'Forward beauty-quark experiment',
    blurb: 'A forward spectrometer that measures the tiny differences between matter and antimatter in decays of particles containing beauty quarks.',
    facts: [['Length', '21 m'], ['Height', '10 m'], ['Width', '13 m'], ['Weight', '5,600 t']],
    detHX: 22,
    detHZ: 7,
    topY: 27,
    spot: { x: -16, z: 23 },
    look: { x: 4, y: 9, z: 0 },
  },
];

// The eight access points around the ring. Odd ones are labelled on the surface.
export const ACCESS_POINTS = [
  { point: 1, angle: 0, name: 'ATLAS', detail: 'Point 1' },
  { point: 2, angle: Math.PI / 4, name: 'ALICE', detail: 'Point 2' },
  { point: 3, angle: Math.PI / 2, name: 'MOMENTUM CLEANING', detail: 'Point 3' },
  { point: 4, angle: 3 * Math.PI / 4, name: 'RF CAVITIES', detail: 'Point 4' },
  { point: 5, angle: Math.PI, name: 'CMS', detail: 'Point 5' },
  { point: 6, angle: 5 * Math.PI / 4, name: 'BEAM DUMP', detail: 'Point 6' },
  { point: 7, angle: 3 * Math.PI / 2, name: 'BETATRON CLEANING', detail: 'Point 7' },
  { point: 8, angle: 7 * Math.PI / 4, name: 'LHCb', detail: 'Point 8' },
];

export const RING_FACTS = [
  ['Circumference', '26,659 m'],
  ['Main dipoles', '1,232'],
  ['Main quadrupoles', '392'],
  ['Dipole field', '8.33 T'],
  ['Dipole temperature', '1.9 K'],
  ['Beam energy, Run 3', '6.8 TeV'],
  ['Proton collision energy', '13.6 TeV'],
  ['Turns per second', '11,245'],
];

export const INJECTOR_INFO = {
  id: 'injectors',
  name: 'Injector complex',
  eyebrow: 'ACCELERATOR CHAIN · SCHEMATIC',
  blurb: 'Protons begin in Linac4, pass through the PS Booster and the Proton Synchrotron, then the Super Proton Synchrotron before injection into the LHC at Point 1 and Point 5.',
  facts: [
    ['Linac4', '160 MeV'],
    ['PS Booster', '2 GeV'],
    ['PS', '26 GeV'],
    ['SPS', '450 GeV'],
    ['SPS ring', '6.9 km'],
    ['LHC', '6.8 TeV'],
  ],
};

export const QUALITY_NOTE = 'The ring, tunnel and four main detectors follow CERN dimensions. Surface terrain, buildings, service props and injector rings are schematic. Distances decide walking and flying speed.';

export const SOURCES = [
  ['CERN', 'Large Hadron Collider', 'https://home.cern/science/accelerators/large-hadron-collider'],
  ['CERN', 'ATLAS experiment', 'https://home.cern/science/experiments/atlas'],
  ['CERN', 'LHC Run 3', 'https://home.cern/press/media-kits/run-3'],
  ['ATLAS', 'Detector and technology', 'https://atlas.cern/discover/detector'],
];
