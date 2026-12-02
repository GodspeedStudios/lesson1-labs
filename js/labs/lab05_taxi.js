// Lab 5: Taxi, wind correction, hold-short markings, run-up and before takeoff (explore). Draft for CFI review:
// magneto limits are C172S POH values. The airplane taxis west on the connector from the parallel taxiway towards
// runway 18L/36R (position read off the NAIP image); the hold-short marking and sign are drawn, not surveyed.
import * as THREE from 'three';
import {groundUp} from './util.js';

// path: d metres along the taxi direction (west), c metres to the right of it (north)
const PATH = {n: 41, e: 215, hdg: 270, at: (d, c = 0) => [41 + c, 215 - d]};
const HOLD = 32, STOP = 26;
const WINDS = [
  {rel: 315, name: 'Quartering headwind from the left', ail: 'L', elev: ['N', 'B']},
  {rel: 135, name: 'Quartering tailwind from the right', ail: 'L', elev: ['F']},
  {rel: 45, name: 'Quartering headwind from the right', ail: 'R', elev: ['N', 'B']},
  {rel: 225, name: 'Quartering tailwind from the left', ail: 'R', elev: ['F']},
];
const D = Math.PI / 180;

function holdShort(api) {
  const g = new THREE.Group();
  const [n0, e0] = PATH.at(HOLD), [n1, e1] = PATH.at(HOLD + 1);
  const p = api.W(n0, e0, api.world.heightAt(n0, e0) + 0.04); g.position.copy(p);
  g.rotation.y = Math.atan2(-(e1 - e0), n1 - n0);   // local +x points along the taxi direction
  const mat = new THREE.MeshBasicMaterial({color: 0xf2c200, polygonOffset: true, polygonOffsetFactor: -4});
  const bar = (x, z, len) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, len).rotateX(-Math.PI / 2), mat); m.position.set(x, 0, z); g.add(m); };
  for (const x of [-0.75, -0.25]) bar(x, 0, 14);                                   // solid: the side you wait on
  for (const x of [0.25, 0.75]) for (let z = -6.6; z < 7; z += 1.8) bar(x, z, 0.9); // dashed: the runway side
  const hit = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 14), new THREE.MeshBasicMaterial({visible: false})); g.add(hit);
  // runway holding position sign: white on red
  const c = document.createElement('canvas'); c.width = 384; c.height = 96; const x = c.getContext('2d');
  x.fillStyle = '#c8102e'; x.fillRect(0, 0, 384, 96); x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(6, 6, 372, 84);
  x.fillStyle = '#fff'; x.font = "700 52px 'Instrument Sans', sans-serif"; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('18L-36R', 192, 52);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Group(); sign.position.set(-0.6, 0, -9.5);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({map: tex})); face.rotation.y = -Math.PI / 2; face.position.set(-0.06, 0.75, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 2.42), new THREE.MeshStandardMaterial({color: 0x222222})); back.position.set(0, 0.75, 0);
  for (const z of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45), back.material); post.position.set(0, 0.22, z); sign.add(post); }
  sign.add(face, back); g.add(sign);
  return {g, hit, sign};
}

export default {
  mode: 'explore', item: 'Taxiing · Wind Correction · Runway Incursion Avoidance · Before Takeoff Check',
  views: ['free', 'cockpit', 'tower'], defaultView: 'free', freeCam: {target: [1, 0.3, 0], pos: [-9, 4, -9]},
  hud: ['rpm'],
  intro: {lead: 'Getting to the runway,', emph: 'safely', body: 'Taxi slowly, set the controls for the wind, stop at the hold-short line, and check the engine and controls before you ask for takeoff.',
    goals: ['Position the yoke for any wind while taxiing', 'Recognise hold-short markings and the runway sign', 'Know what the run-up checks and when to stop']},
  mount(api) {
    const st = api.state;
    st.d = 0; st.v = 0; st.power = false; st.rpm = 1000; st.mag = 'BOTH'; st.ctl = {pitch: 0, roll: 0};
    st.seen = {}; st.windIdx = 0; st.solved = new Set(); st.pick = {ail: null, elev: null};
    const hs = holdShort(api); api.add(hs.g);
    api.onPick(hs.hit, () => { st.seen.hold = true; api.say('The solid lines: wait here until you are cleared onto the runway.', 3.5); });
    api.onPick(hs.sign, () => { st.seen.sign = true; api.say('Runway holding position sign: white on red. Beyond it is runway 18L-36R.', 3.5); });
    const wind = api.arrow(0x4fc3f7, 0.12); api.add(wind); wind.visible = false;
    const windLabel = api.label('Wind', {size: 0.03}); api.add(windLabel); windLabel.visible = false;

    const P = {};
    P.taxi = api.dock.html('<label>Taxi</label><div class="row"><button id="tx-go">Add a little power</button><button id="tx-idle">Power to idle</button><button id="tx-brake">Brakes</button><button id="tx-reset">Back to the start</button></div>');
    P.taxi.querySelector('#tx-go').onclick = () => { st.power = true; st.brake = false; };
    P.taxi.querySelector('#tx-idle').onclick = () => { st.power = false; };
    P.taxi.querySelector('#tx-brake').onclick = () => { st.power = false; st.brake = true; };
    P.taxi.querySelector('#tx-reset').onclick = () => { st.d = 0; st.v = 0; st.power = false; };

    P.wind = api.dock.html(`<label>Wind: <output id="w-name"></output></label>
      <div class="row"><span class="mini">Yoke</span><button data-a="L">Turned left</button><button data-a="N">Centred</button><button data-a="R">Turned right</button></div>
      <div class="row"><span class="mini">Elevator</span><button data-e="B">Yoke back</button><button data-e="N">Neutral</button><button data-e="F">Yoke forward</button></div>
      <div class="row"><button id="w-check" class="primary">Check</button></div>`);
    const wName = P.wind.querySelector('#w-name');
    const setWind = () => { wName.textContent = `${WINDS[st.windIdx].name} (${st.solved.size} of ${WINDS.length} done)`; st.pick = {ail: null, elev: null}; P.wind.querySelectorAll('[data-a],[data-e]').forEach((b) => b.classList.remove('on')); st.ctl = {pitch: 0, roll: 0}; };
    P.wind.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => { st.pick.ail = b.dataset.a; P.wind.querySelectorAll('[data-a]').forEach((x) => x.classList.toggle('on', x === b)); st.ctl.roll = {L: -1, N: 0, R: 1}[b.dataset.a]; });
    P.wind.querySelectorAll('[data-e]').forEach((b) => b.onclick = () => { st.pick.elev = b.dataset.e; P.wind.querySelectorAll('[data-e]').forEach((x) => x.classList.toggle('on', x === b)); st.ctl.pitch = {B: 0.6, N: 0, F: -1}[b.dataset.e]; });
    P.wind.querySelector('#w-check').onclick = () => {
      const w = WINDS[st.windIdx];
      if (!st.pick.ail || !st.pick.elev) { api.say('Choose a yoke position and an elevator position.', 2.5, true); return; }
      const ok = st.pick.ail === w.ail && w.elev.includes(st.pick.elev);
      if (!ok) { api.say(w.elev[0] === 'F' ? 'Tailwind: turn away from the wind and hold the yoke forward ("dive away").' : 'Headwind: turn the yoke into the wind, elevator neutral ("climb into it").', 4, true); return; }
      st.solved.add(st.windIdx); api.say('Correct.', 1.5);
      if (st.solved.size < WINDS.length) { st.windIdx = (st.windIdx + 1) % WINDS.length; setTimeout(setWind, 1200); } else wName.textContent = 'All four done';
    };
    setWind();

    P.runup = api.dock.html(`<label>Run-up <output id="ru-rpm"></output></label>
      <div class="row"><button id="ru-1800">Throttle to 1,800 RPM</button><button id="ru-idle">Throttle to idle</button></div>
      <div class="row"><span class="mini">Magnetos</span><button data-m="L">L</button><button data-m="BOTH" class="on">BOTH</button><button data-m="R">R</button></div>`);
    const ruOut = P.runup.querySelector('#ru-rpm');
    P.runup.querySelector('#ru-1800').onclick = () => { st.runup = true; };
    P.runup.querySelector('#ru-idle').onclick = () => { st.runup = false; };
    P.runup.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => {
      st.mag = b.dataset.m; P.runup.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('on', x === b));
      if (st.runup && st.mag !== 'BOTH') st.seen[`mag${st.mag}`] = true;
      if (st.mag === 'BOTH' && st.seen.magL && st.seen.magR) st.seen.magBack = true;
    });

    P.controls = api.dock.pad('Yoke', 'Drag: full travel in every direction', (x, y) => {
      st.ctl = {roll: x, pitch: y};
      if (y > 0.8) st.seen.back = true; if (y < -0.8) st.seen.fwd = true; if (x > 0.8) st.seen.right = true; if (x < -0.8) st.seen.left = true;
    });
    P.controlsBox = document.querySelector('#dock .pad')?.closest('.ctl');

    st.only = (k) => {
      const map = {taxi: P.taxi, wind: P.wind, runup: P.runup, controls: P.controlsBox};
      for (const [name, el] of Object.entries(map)) if (el) el.style.display = name === k ? '' : 'none';
      st.windOn = k === 'wind';
      if (k !== 'controls' && k !== 'wind') st.ctl = {pitch: 0, roll: 0};
      if (k !== 'runup') { st.runup = false; st.mag = 'BOTH'; }
    };
    return {
      update(dt) {
        const target = st.power ? 3 : 0;
        if (st.brake) st.v = Math.max(0, st.v - 2.2 * dt);
        else st.v += Math.max(-0.25 * dt, Math.min(0.6 * dt, target - st.v));
        if (st.v > 0.5) st.seen.roll = true;
        if (st.seen.roll && st.brake && st.v === 0) st.seen.stop = true;
        st.d += st.v * dt;
        if (st.d > STOP) { st.d = STOP; st.v = 0; st.power = false; api.say('Stopped before the hold-short line.', 2); }
        const [n, e] = PATH.at(st.d);
        api.setPose(n, e, groundUp(api, n, e), PATH.hdg, 0, 0);
        const rpmT = st.runup ? 1800 - (st.mag === 'L' ? 100 : st.mag === 'R' ? 75 : 0) : st.power ? 1200 : 1000;
        st.rpm += (rpmT - st.rpm) * Math.min(1, dt * 3);
        api.ac.setControls({pitch: st.ctl.pitch, roll: st.ctl.roll, yaw: 0, flaps: 0, trim: 0, rpm: st.rpm}, dt);
        api.setFrame({ias: 0, pitch: 0, roll: 0, alt: 645, agl: 0, vs: 0, hdg: PATH.hdg, turn: 0, ball: 0, rpm: st.rpm, flaps: 0, g: 1, thr: 0.1, n, e, up: 0});
        if (st.runup && st.rpm > 1780) st.seen.runup = true;
        ruOut.textContent = `${Math.round(st.rpm / 5) * 5} RPM${st.mag !== 'BOTH' && st.runup ? ` · drop ${Math.round(1800 - st.rpm)}` : ''}`;
        wind.visible = windLabel.visible = !!st.windOn;
        if (st.windOn) {
          const b = (PATH.hdg + WINDS[st.windIdx].rel) * D, u = new THREE.Vector3(Math.cos(b), 0, Math.sin(b));
          const o = api.W(n, e, groundUp(api, n, e) + 1.2).add(u.clone().multiplyScalar(13));
          wind.set(o, u.clone().negate(), 7); windLabel.position.copy(o).add(new THREE.Vector3(0, 1, 0));
        }
      },
    };
  },
  steps: [
    {title: 'Moving and stopping', enter: (api) => { api.state.only('taxi'); api.focus([1, 0.3, 0], [-9, 4, -9]); },
      body: 'Add a little power to get rolling, then bring it back. Steer with the rudder pedals (they turn the nosewheel), not the yoke. Keep it to a brisk walking pace, and test the brakes as soon as you start moving.',
      task: 'Start rolling, then stop with the brakes.', done: (api) => !!api.state.seen.stop,
      trap: 'Taxiing too fast and riding the brakes. Use as little power as you need.'},
    {title: 'Wind while taxiing', enter: (api) => { api.state.only('wind'); api.focus([0, 0.3, 0], [-12, 9, -2]); },
      body: 'Wind can lift a wing or the tail. Position the yoke so it holds the airplane down: "climb into a headwind, dive away from a tailwind".',
      rows: [['Headwind from one side', 'Yoke turned into the wind, elevator neutral'], ['Tailwind from one side', 'Yoke turned away from the wind and held forward']],
      task: 'Set the controls correctly for all four winds.', done: (api) => api.state.solved.size >= WINDS.length,
      why: 'A strong quartering tailwind is the most dangerous: it can get under the tail and the upwind wing.'},
    {title: 'Hold-short markings', enter: (api) => { api.state.only('taxi'); const x = HOLD - api.state.d; api.focus([x, 0, 0], [x - 14, 5, -8]); },
      body: 'Ahead is a runway holding position marking: two solid yellow lines and two dashed lines, and a red sign with the runway number. The airplane is on the solid side.',
      predict: {q: 'You are on the solid-line side. Can you cross without a clearance?', options: ['No, you need a clearance to cross', 'Yes, as long as nobody is landing', 'Yes, the dashed side is the one that needs a clearance'], answer: 0,
        reveal: 'No. From the solid side you need a clearance onto or across the runway. From the dashed side (exiting a runway) you may cross to get clear.'},
      task: 'Click the hold-short lines and the runway sign.', done: (api) => api.state.seen.hold && api.state.seen.sign,
      why: 'Runway incursions are one of the biggest risks at a towered airport. When in doubt, stop and ask.'},
    {title: 'Engine run-up', enter: (api) => { api.state.only('runup'); api.focus([1.5, 0.4, 0], [5.5, 1.4, -5.5]); },
      body: 'Into the wind if you can, brakes held. Throttle to 1,800 RPM, then check each magneto: switch to L, note the drop, back to BOTH, then R, then BOTH.',
      task: 'Run up to 1,800 RPM, check L and R, and return to BOTH.', done: (api) => { const s = api.state.seen; return s.runup && s.magL && s.magR && s.magBack; },
      predict: {q: 'Left magneto drops 100 RPM, right drops 175 RPM. Is that acceptable?', options: ['No: the right drop is over the 150 RPM limit', 'Yes: both mags still run the engine', 'Yes: the difference is under 100 RPM'], answer: 0,
        reveal: 'No. In the C172S the drop must not exceed 150 RPM on either magneto, with no more than 50 RPM difference between them. Use the limits in your POH and talk to your CFI.'},
      why: 'No drop at all is a problem too: it can mean the magneto is not grounding (a "hot mag").'},
    {title: 'Flight controls: free and correct', enter: (api) => { api.state.only('controls'); api.focus([-2.5, 0.6, 0], [-11, 3, -7]); },
      body: 'Move the yoke all the way in every direction. Watch the elevator and ailerons: they must move freely, and the right way.',
      task: 'Full back, full forward, full left and full right.', done: (api) => { const s = api.state.seen; return s.back && s.fwd && s.left && s.right; },
      trap: 'Checking only that the yoke moves. Look outside: the surfaces have to move in the correct direction.'},
    {title: 'Before takeoff', enter: (api) => { api.state.only(''); api.focus([1, 0.3, 0], [-9, 4, -9]); },
      body: 'The last items before you call the tower. Use the academy checklist; these are typical.',
      rows: [['Doors and windows', 'closed and latched'], ['Flight instruments', 'set (altimeter, heading)'], ['Fuel selector', 'BOTH'], ['Mixture', 'as required'],
        ['Trim', 'takeoff'], ['Flaps', 'as required'], ['Transponder', 'ALT'], ['Lights', 'as required'], ['Takeoff briefing', 'done']]},
  ],
  quiz: [
    {q: 'Taxiing with a quartering tailwind from the left. How do you hold the yoke?', options: ['Turned right and forward', 'Turned left and back', 'Turned left and forward', 'Centred'], answer: 0, why: '"Dive away from a tailwind": away from the wind (right) and forward.'},
    {q: 'How do you steer the C172 on the ground?', options: ['Rudder pedals', 'Yoke', 'Throttle', 'Ailerons'], answer: 0, why: 'The pedals turn the nosewheel; differential braking helps for tight turns.'},
    {q: 'At a hold-short marking, which lines tell you to stop and wait for a clearance?', options: ['The solid lines on your side', 'The dashed lines', 'Neither'], answer: 0, why: 'Solid lines on your side: hold short until cleared.'},
    {q: 'During the run-up, what is the C172S limit for a single magneto drop?', options: ['150 RPM', '50 RPM', '300 RPM', 'There is no limit'], answer: 0, why: '150 RPM maximum drop, 50 RPM maximum difference (C172S POH).'},
  ],
};
