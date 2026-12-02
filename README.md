# Lesson 1 Labs — Godspeed Tutor

Ten interactive labs for Private Pilot Lesson 1 (Dual Local) at KDTO. The student never flies; they watch recorded
flights from a real flight model, move controls and sliders, predict what happens, compare "what if" mistakes, and
finish each lab with a short check.

## Run it

```powershell
node serve.mjs
```

Then open http://localhost:5180. Node 18 or later. There is no build step; three.js 0.170 loads from jsDelivr, so the
machine needs internet access.

Open a lab directly with `#lab-1` … `#lab-10` (the older `#/lab/1` form still works).

## Hosted copies

**GitHub Pages (public):** https://godspeedstudios.github.io/lesson1-labs/ — repository
https://github.com/GodspeedStudios/lesson1-labs. It serves this folder as-is from `main`, so to update the site,
commit and push; it redeploys in about a minute.

**claude.ai Artifact (private):** the labs are also published as a private claude.ai Artifact: https://claude.ai/artifact/GuEXMniRNrNRJz4FcbhRTW. Share it
from the page's Share menu. To update it after a change:

```powershell
node tools/build_artifact.mjs <outDir>
```

then republish `<outDir>/index.html` with the files listed in `<outDir>/files.json`. The build drops the
`<html>/<head>/<body>` wrapper (the host adds its own) and ships `.bin`/`.glb` files as base64 `.b64.txt`, because the
host only serves web file types; `js/core/scene.js` decodes them when `window.__labsPacked` is set. The Draco decoder is
in `vendor/draco/` so nothing but three.js comes from a CDN.

## The labs

| # | Lab | Type | What the student does |
|---|-----|------|----------------------|
| 1 | The airplane and its controls | Explore | Yoke pad, rudder, trim, flaps; adverse yaw |
| 2 | Preflight walk-around | Explore | Click stations around the airplane; ARROW, fuel, oil; find the planted fault (pitot cover) |
| 3 | Instruments and engine start | Explore | Sliders drive the six-pack in the cockpit; engine start checklist in order |
| 4 | Exchange of controls and radio calls | Explore | Three-step exchange, KDTO frequencies, build a ground call, readbacks, light signals |
| 5 | Taxiing and the before-takeoff check | Explore | Taxi and brake, wind-correction controls, hold-short marking and sign, run-up, controls check |
| 6 | Takeoff and climb | Replay | 36L takeoff; what-ifs: early/late rotation, no right rudder |
| 7 | Pitch + power = performance | Explore | Pitch and power sliders solved by the flight model; Vy climb; level-off replays |
| 8 | Medium-banked turns | Replay | Lift-vector overlay; what-ifs: no back pressure, skid, slip |
| 9 | Traffic pattern, approach and landing | Replay | Left pattern to 36L with PAPI; what-ifs: high, low, fast |
| 10 | Go-around and after landing | Replay | Go-around order; what-if: flaps up all at once; after-landing and securing |

## Where things are

- `js/labs/labNN_*.js` — one file per lab: steps, text, predictions and quiz. **All lesson content lives here.**
- `js/labs/index.js` — titles, blurbs and timings shown on the home page.
- `js/sim/flight.js` — C172 flight model (ported from the Unreal project).
- `js/sim/scenarios.js` — scripted pilots that record the replay flights; `node tools/test_scenarios.mjs` checks them.
- `js/sim/kdto.js` — runway ends from the FAA data, PAPI, magnetic variation, pattern altitude.
- `js/core/` — scene (terrain, aircraft, panel), player (cards, views, overlays, quiz), instrument drawing.
- `assets/` — Draco-compressed C172 model, KDTO terrain and NAIP imagery, fonts, logo.

## Embedding in Godspeed Tutor

Put the folder on any static host and load `index.html` in an iframe. The page posts events to its parent:

```js
window.addEventListener('message', (e) => {
  if (e.data?.source !== 'godspeed-labs') return;
  // e.data = {source, lesson: 1, event, lab, ...}
  // events: lab_opened, step, predict {correct}, view, lab_complete {score, total}
});
```

Progress is also saved in the browser under the `localStorage` key `godspeed.lesson1.labs`. The checks are practice only;
nothing is graded or sent anywhere else.

## Needs a CFI review before students use it

All text is a draft. In particular:

- Checklists (engine start, run-up, before takeoff, after landing, securing) are generic C172 flows. Replace them with
  the academy checklist wording.
- Speeds and limits are C172S POH values (white arc 40–85, green 48–129, yellow 129–163, VNE 163, Vy 74, 150 RPM max
  mag drop / 50 RPM difference, 5 qt minimum oil). Confirm against the fleet POHs.
- KDTO frequencies (ATIS 119.325, Ground 123.95, Tower 119.95): confirm in the current Chart Supplement.
- Radio phraseology and the "at the academy ramp" position in Lab 4.
- Lab 5's hold-short marking and sign are drawn on a connector to 18L-36R read off the aerial image, not surveyed.
- Lab 7 values come from the flight model, which is tuned to be close to a C172 but is not certified data.

## Data sources

- Runway ends and elevations: FAA airport data (via AirNav), magnetic variation 4° E.
- Terrain: USGS 3DEP. Imagery: USDA NAIP (shifted 8 m west to line up with the FAA coordinates).
- Aircraft: the C172 model supplied for the project, exported with `D:\Godspeed3D\Tools\blender\export_c172_glb.py`.
- Terrain files are built with `D:\Godspeed3D\Tools\terrain\make_web_terrain.py`.
