# LHC Cutaway

Interactive 3D cutaway of CERN's Large Hadron Collider. The 26,659 m ring, its 100 m deep tunnel, 1,232 dipole magnets, 392 quadrupole magnets and four main detectors are built at scale around an open cutaway trench. Click any surface to drop a person at 1.72 m eye height, walk the detector halls, or fly the ring as a drone.

**Live:** https://jacoblbagent.github.io/lhc-3d/  
**Local:** http://localhost:5281/  
**Source:** https://github.com/jacoblbagent/lhc-3d

![LHC Cutaway overview](public/preview-overview.png)

![ATLAS cavern in first person](public/preview-street.png)

![Drone view of the ATLAS cavern](public/preview-drone.png)

## Controls

| Mode | Input | Action |
| --- | --- | --- |
| Any | Click a surface | Drop or teleport the person there and switch to Street |
| Any | Click a detector or its label | Drop at that detector's viewing spot |
| Overview | Drag | Orbit around the site |
| Overview | Shift + drag, or right-drag | Pan the orbit target |
| Overview | Wheel | Zoom |
| Street | Drag | Look around |
| Street | W A S D or arrow keys | Walk at 3.5 m/s, Shift to run at 8.4 m/s |
| Street | Click a surface | Teleport to it |
| Drone | Drag | Look in any direction, no roll |
| Drone | W A S D or arrow keys | Fly horizontally along the view heading |
| Drone | E or Space / Q or C | Climb / descend |
| Drone | Shift | Boost to 3.3 times cruise speed |
| Drone | Wheel | Set cruise speed, 8 to 400 m/s |
| Drone | Click a surface | Drop the person there and switch to Street |
| Any | 1, 2, 3 | Overview, Street, Drone |
| Any | H | Open or close the field notes |
| Any | Esc | Close the field notes or the info card |

The site map in the corner is also clickable: it drops a person at that spot on the site. On touch screens, drag the canvas to look, tap to drop, and use the on-screen joystick to walk or fly.

## What is modelled

- The full LHC ring at 26,659 m circumference, cut open in a 100 m deep trench.
- The glass tunnel envelope, two counter-rotating beam paths, 444 ribs, 444 cradles, 1,232 dipoles and 392 quadrupoles laid out on the eight arcs.
- Four detector caverns in an 8.4 m pit with access ramps, catwalks, travelling cranes, forecourt containers and painted floors. ATLAS, CMS, ALICE and LHCb each have their own geometry and palette.
- Surface compounds at all eight access points, with control buildings, assembly halls, carports, site cabins and wayfinding signs. Points 3, 4, 6 and 7 carry their real roles: momentum cleaning, RF cavities, beam dump and betatron cleaning.
- The injector chain shown schematically on the inner plain: Linac4, PS Booster, PS, SPS and transfer lines to Point 1 and Point 5.
- Terrain, woodland, fields and hills, plus a continuous site map and a dropped person in hi-vis with a marked landing ring.

## Accuracy

The ring, tunnel and four main detector dimensions follow CERN figures. Surface terrain, buildings, site props, the cutaway treatment and the injector rings are schematic. Walking and flying speeds are tied to real distances, so crossing the ring on foot takes about as long as walking 27 km.

Figures used in the interface:

| Figure | Value | Source |
| --- | --- | --- |
| Circumference | 26,659 m | CERN, Large Hadron Collider |
| Main dipoles | 1,232, each 15 m long | CERN, Large Hadron Collider |
| Main quadrupoles | 392, each 5 to 7 m long | CERN, Large Hadron Collider |
| Dipole temperature | 1.9 K | CERN, Large Hadron Collider |
| Beam energy, Run 3 | 6.8 TeV per beam | CERN, Run 3 |
| Proton collision energy | 13.6 TeV | CERN, Run 3 |
| ATLAS | 46 m long, 25 m diameter, 7,000 t | CERN / ATLAS |
| CMS | 21 m long, 15 m diameter, 14,000 t | CERN / CMS |
| ALICE | 26 m long, 16 m diameter, 10,000 t | CERN / ALICE |
| LHCb | 21 m long, 10 m high, 13 m wide, 5,600 t | CERN / LHCb |

Sources:

- CERN, Large Hadron Collider: https://home.cern/science/accelerators/large-hadron-collider
- CERN, ATLAS experiment: https://home.cern/science/experiments/atlas
- CERN, Run 3 media kit: https://home.cern/press/media-kits/run-3
- ATLAS, Detector and technology: https://atlas.cern/discover/detector

## Stack and run

Three.js 0.170 with Vite 6 and plain ES modules. No UI framework. Instrument Sans and JetBrains Mono are bundled locally. Static opaque geometry is merged by material at load time.

```bash
npm install
npm run dev      # Vite dev server on http://127.0.0.1:5281
npm run build    # production build into docs/
npm run serve    # vite preview on http://127.0.0.1:5281
```

The production build is written to `docs/` so GitHub Pages serves it from `main` at `/docs`. The Hermes web UI start script serves the same `docs/` folder as static files on port 5281.

## Layout

```text
index.html           HUD, info card, help overlay, loading screen
src/main.js          scene assembly, camera modes, click-to-drop, minimap, labels, input
src/config.js        figures, detector data, site layout constants
src/terrain.js       terrain, cutaway trench, beam ribbon, roads, trees, sky
src/ring.js          tunnel, magnets, injectors, surface compounds
src/detectors.js     four caverns, detector models, ramps, cranes, forecourt props
src/avatar.js        dropped person and landing marker
src/merge.js         static geometry merging by material
src/utils.js         maths, noise, textures, ring transforms
src/style.css        HUD and responsive layout
assets/fonts/        bundled Instrument Sans and JetBrains Mono
public/              preview images copied into the build (overview, street, drone)
docs/                built site served by GitHub Pages and the local start script
```

## Notes

- URL parameters `el`, `az`, `dist`, `fov`, `tx` and `ty` override the overview camera for inspection, for example `/?el=0.68&dist=11800&fov=43&az=-0.82&ty=-45`.
- `window.__lhc` exposes the scene, camera, state and a few test helpers for browser automation.
- Rendering uses logarithmic depth, ACES tone mapping, one shadow-casting sun with a 175 m shadow frustum that follows the camera, and a studio environment map for fill inside the caverns.
