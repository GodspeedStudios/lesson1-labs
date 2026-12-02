// Lab 7: Pitch + power = performance (explore). Sliders set the pitch attitude and power; the flight model finds
// where the airplane settles (airspeed and climb/descent). Then two recorded level-offs. Draft for CFI review.
import * as THREE from 'three';
import {steadyState} from '../sim/flight.js';
import {levelOff, sampleAt} from '../sim/scenarios.js';

const N = -2000, E = 2500, UP = 720;   // 3,000 ft MSL, east of the airport
const REPLAY_SPEED = 3;
export default {
  mode: 'explore', item: 'Straight and Level Flight · Climbs, Descents, and Level Offs',
  views: ['side', 'chase', 'free', 'cockpit'], defaultView: 'side', sideDist: 26, sideFov: 30, freeCam: {target: [0, 0, 0], pos: [-14, 3, -12]},
  hud: ['ias', 'vs', 'pitch', 'rpm', 'alt'],
  intro: {lead: 'Pitch + power =', emph: 'performance', body: 'Choose a pitch attitude and a power setting, and the airplane settles at the airspeed and climb or descent that combination gives. This is the flight model working it out, not an animation.',
    goals: ['Fly straight and level by choosing pitch and power', 'See how pitch and power together set airspeed and climb', 'Lead the level-off']},
  mount(api) {
    const st = api.state;
    st.pitch = 6; st.thr = 0.6; st.res = null; st.seen = {}; st.replay = null;
    const flight = api.arrow(0xffb600, 0.06); api.add(flight);
    const flightLabel = api.label('Flight path', {size: 0.026}); api.add(flightLabel);
    let pending = 0;
    const solve = () => { st.res = steadyState(st.pitch, st.thr); };
    const queue = () => { clearTimeout(pending); pending = setTimeout(solve, 80); };
    api.dock.slider('Pitch attitude', -5, 12, 0.5, st.pitch, (v) => `${v.toFixed(1)}°`, (v) => { st.pitch = v; queue(); });
    api.dock.slider('Power (throttle)', 0.3, 1, 0.01, st.thr, (v) => `${Math.round(v * 100)}%`, (v) => { st.thr = v; queue(); });
    solve();
    st.playLevelOff = (variant) => {
      st.replay = {rec: levelOff(variant), t: 0, variant, max: 0};
      st.seen[variant] = false;
      api.setView('chase');
    };
    st.showLevelOff = () => {
      if (st.loBox) return;
      st.loBox = api.dock.html('<label>Watch a level-off at 3,000 ft</label><div class="row"><button id="lo-lead">Lead by 70 ft</button><button id="lo-late">Start at 3,000</button><button id="lo-back">Back to sliders</button></div>');
      st.loBox.querySelector('#lo-lead').onclick = () => st.playLevelOff('lead');
      st.loBox.querySelector('#lo-late').onclick = () => st.playLevelOff('late');
      st.loBox.querySelector('#lo-back').onclick = () => { st.replay = null; api.setView('side'); };
    };
    return {
      update(dt) {
        if (st.replay) {
          const r = st.replay; r.t = Math.min(r.t + dt * REPLAY_SPEED, r.rec.tEnd);
          const f = sampleAt(r.rec, r.t);
          api.setPose(f.n, f.e, f.up, f.hdg, f.pitch, f.roll);
          api.ac.setControls({pitch: f.cp, roll: f.cr, yaw: f.cy, flaps: f.flaps, trim: f.trim, rpm: f.rpm}, dt * REPLAY_SPEED);
          api.setFrame(f);
          r.max = Math.max(r.max, f.alt);
          if (r.t >= r.rec.tEnd && st.seen[r.variant] === false) {
            st.seen[r.variant] = r.max;
            api.say(`Highest point: ${Math.round(r.max).toLocaleString()} ft (${Math.round(r.max - 3000)} ft over)`, 5);
          }
          flight.visible = false; flightLabel.visible = false;
          return;
        }
        const r = st.res; if (!r) return;
        const tas = r.ias / 0.95, gamma = Math.atan2(r.vs / 196.85, tas / 1.944);
        api.setPose(N, E, UP, 0, st.pitch, 0);
        api.ac.setControls({pitch: 0, roll: 0, yaw: 0, flaps: 0, trim: 0, rpm: r.rpm}, dt);
        api.setFrame({ias: r.ias, vs: r.vs, pitch: st.pitch, roll: 0, alt: 3000, agl: 2360, hdg: 4, turn: 0, ball: 0, rpm: r.rpm, flaps: 0, g: 1, thr: st.thr, stall: r.stall, n: N, e: E, up: UP});
        const dir = new THREE.Vector3(Math.cos(gamma), Math.sin(gamma), 0);
        const origin = api.W(N, E, UP).add(new THREE.Vector3(2.5, 0, 0));
        flight.set(origin, dir, 4); flight.visible = true; flightLabel.visible = true;
        flightLabel.setText(Math.abs(r.vs) < 100 ? 'Level' : r.vs > 0 ? `Climbing ${Math.round(r.vs / 10) * 10} fpm` : `Descending ${Math.round(-r.vs / 10) * 10} fpm`);
        flightLabel.position.copy(origin).add(dir.clone().multiplyScalar(3)).add(new THREE.Vector3(0, 1.1, 0));
      },
    };
  },
  onStep(api, i) { if (api.state.loBox) api.state.loBox.style.display = i === 6 ? '' : 'none'; if (i !== 6 && api.state.replay) { api.state.replay = null; api.setView('side'); } },
  steps: [
    {title: 'Straight and level', body: 'Find a pitch attitude and power setting that hold 3,000 ft (vertical speed near zero) at about 100 knots.',
      task: 'Get level flight: vertical speed within 100 fpm, airspeed 95–110 kt.',
      done: (api) => { const r = api.state.res; return r && Math.abs(r.vs) < 100 && r.ias >= 95 && r.ias <= 110; },
      why: 'Straight and level is a pitch attitude (where the nose sits on the horizon) plus a power setting. Find them, then trim.'},
    {title: 'Add power, hold the attitude', enter: (api) => { const s = api.state; s.base = {pitch: s.pitch, thr: s.thr, ias: s.res?.ias}; },
      predict: {q: 'You add power but hold the nose exactly where it is. What happens?', options: ['You speed up, and climb only a little', 'You climb a lot at the same airspeed', 'You slow down'], answer: 0,
        reveal: 'Mostly you speed up. To turn extra power into a climb, the nose has to come up as well. In the real airplane it tends to rise by itself, because the trim holds a speed.'},
      task: 'Keep the same pitch and add power until the airspeed goes up by 5 knots or more.',
      done: (api) => { const s = api.state, r = s.res; return r && s.base && Math.abs(s.pitch - s.base.pitch) < 0.6 && s.thr > s.base.thr && r.ias > s.base.ias + 5; }},
    {title: 'Power plus attitude: a climb', body: 'Now keep the extra power and raise the nose until the airspeed is back where it was in level flight.',
      task: 'Get back within 4 knots of your level-flight airspeed while climbing at least 300 fpm.',
      done: (api) => { const s = api.state, r = s.res; return r && s.base && Math.abs(r.ias - s.base.ias) <= 4 && r.vs > 300; },
      why: 'Pitch + power = performance. Neither one alone gives you a climb at a chosen speed; you set both.'},
    {title: 'Raise the nose, keep the power', enter: (api) => { api.state.base2 = {thr: api.state.thr, ias: api.state.res?.ias}; },
      predict: {q: 'Now you raise the nose and leave the power alone. What happens to the airspeed?', options: ['It decreases', 'It increases', 'It stays the same'], answer: 0,
        reveal: 'It decreases. With the same power, a higher attitude trades speed for climb.'},
      task: 'Raise the pitch without touching the power until the airspeed drops by 5 knots or more.',
      done: (api) => { const s = api.state; return s.base2 && Math.abs(s.thr - s.base2.thr) < 0.02 && s.res && s.res.ias < s.base2.ias - 5; }},
    {title: 'Climb at Vy', body: 'For the best rate of climb: full power, then adjust the pitch until the airspeed settles at Vy, 74 knots.',
      task: 'Full power (95% or more) and an airspeed of 69–79 kt.', done: (api) => { const s = api.state; return s.thr >= 0.95 && s.res && Math.abs(s.res.ias - 74) <= 5; },
      why: 'In the climb, pitch controls the airspeed: nose up to slow down, nose down to speed up.'},
    {title: 'Cruise descent', body: 'Reduce the power and lower the nose a little to keep 90–100 knots. You should see about 500 fpm down.',
      task: 'Descend between 300 and 700 fpm at 85–110 kt.', done: (api) => { const r = api.state.res; return r && r.vs <= -300 && r.vs >= -700 && r.ias >= 85 && r.ias <= 110; }},
    {title: 'Leading the level-off', enter: (api) => api.state.showLevelOff(),
      body: 'Climbing at about 700 fpm, start lowering the nose about 10% of the climb rate early (70 ft before the altitude). Then let the speed build, set cruise power and trim.',
      task: 'Watch both level-offs (buttons below) and compare the highest altitude.',
      done: (api) => typeof api.state.seen.lead === 'number' && typeof api.state.seen.late === 'number',
      trap: 'Waiting until the altimeter reads 3,000 before lowering the nose: the airplane keeps climbing while you do it and overshoots.'},
  ],
  quiz: [
    {q: 'You want to climb at the same airspeed you have in level flight. What do you change?', options: ['Add power and raise the nose', 'Raise the nose only', 'Add power only', 'Lower the nose and add power'], answer: 0, why: 'Pitch + power = performance: both change together.'},
    {q: 'In a climb at full power, the airspeed is below Vy. What do you do?', options: ['Lower the nose slightly', 'Raise the nose', 'Reduce power'], answer: 0, why: 'Pitch controls airspeed: lower the nose to speed up.'},
    {q: 'Climbing at 600 fpm, when do you start the level-off for 3,000 ft?', options: ['At 3,000 ft', 'About 60 ft early (2,940)', '300 ft early', 'After 3,000 ft'], answer: 1, why: 'Lead by about 10% of the vertical speed.'},
    {q: 'What is the order for a level-off from a climb?', options: ['Attitude, power, trim', 'Power, trim, attitude', 'Trim, attitude, power'], answer: 0, why: 'Attitude (lower the nose), let it accelerate, power back, then trim.'},
  ],
};
