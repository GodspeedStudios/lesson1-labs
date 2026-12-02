// Lab 3: Cockpit and instruments, then engine start (explore). Sliders drive the six-pack so the student sees
// what each instrument shows. Draft for CFI review: speeds are C172S POH values; the start flow is generic and
// must be replaced by the academy checklist wording.
import {PARK, groundUp} from './util.js';

const N = 900, E = -2500, FT = 3.28084;
const MAG = 4;
const START = [
  ['Preflight inspection', 'complete'], ['Seats and seat belts', 'adjusted and locked'], ['Brakes', 'test and set'],
  ['Circuit breakers', 'check in'], ['Avionics master', 'off'], ['Fuel selector', 'BOTH'], ['Fuel shutoff valve', 'ON (pushed in)'],
  ['Mixture', 'rich'], ['Throttle', 'open ¼ inch'], ['Beacon', 'on'], ['Master switch', 'on'],
  ['Propeller area', '"CLEAR PROP!"'], ['Magnetos', 'START, release to BOTH'], ['Oil pressure', 'green within 30 s'], ['Avionics master', 'on'],
];
export default {
  mode: 'explore', item: 'Cockpit Management · Engine Starting · Use of Checklists',
  views: ['cockpit', 'free'], defaultView: 'cockpit', cockpitLook: {yaw: 0, pitch: -0.42}, cockpitFov: 42,
  freeCam: {target: [0, 0.3, 0], pos: [-8, 3, -9]},
  hud: [],
  intro: {lead: 'Read the', emph: 'six-pack', body: 'Six instruments tell you what the airplane is doing. Use the sliders to move the airplane and watch each instrument respond. Then work through the engine start.',
    goals: ['Name the six flight instruments and what each one shows', 'Read the airspeed arcs', 'Follow the engine start flow with a checklist']},
  mount(api) {
    const st = api.state;
    st.v = {ias: 100, pitch: 2, bank: 0, alt: 3000, hdg: 360, vs: 0, slip: 0};
    st.mode = 'air'; st.startIdx = 0; st.rpm = 0;
    const fmt = {
      ias: (v) => `${v} kt`, pitch: (v) => `${v > 0 ? '+' : ''}${v}°`, bank: (v) => (v === 0 ? 'level' : `${Math.abs(v)}° ${v < 0 ? 'left' : 'right'}`),
      alt: (v) => `${v.toLocaleString()} ft`, hdg: (v) => String(v).padStart(3, '0'), vs: (v) => `${v > 0 ? '+' : ''}${v} fpm`,
      slip: (v) => (v === 0 ? 'coordinated' : v > 0 ? 'right rudder' : 'left rudder'),
    };
    const S = {
      ias: ['Airspeed', 0, 170, 1], pitch: ['Pitch', -10, 15, 1], bank: ['Bank', -45, 45, 1], alt: ['Altitude', 1000, 5000, 10],
      hdg: ['Heading (magnetic)', 1, 360, 1], vs: ['Vertical speed', -1500, 1500, 50], slip: ['Rudder (ball)', -1, 1, 0.1],
    };
    st.sliders = {};
    for (const [k, [label, min, max, step]] of Object.entries(S)) {
      st.sliders[k] = api.dock.slider(label, min, max, step, st.v[k], fmt[k], (v) => { st.v[k] = v; });
    }
    st.show = (keys) => { if (!keys.includes('start')) st.mode = 'air'; for (const [k, s] of Object.entries(st.sliders)) s.el.closest('.ctl').style.display = keys.includes(k) ? '' : 'none'; if (st.startBox) st.startBox.style.display = keys.includes('start') ? '' : 'none'; };
    st.goAir = () => { st.mode = 'air'; };
    st.goGround = () => {
      st.mode = 'ground';
      if (!st.startBox) {
        st.startBox = api.dock.html('<label>Engine start: click the next item</label><div class="row checklist"></div>');
        const row = st.startBox.querySelector('.row');
        // shuffled so the student has to know the order
        const order = START.map((_, i) => i).sort((a, b) => ((a * 7 + 3) % 15) - ((b * 7 + 3) % 15));
        for (const i of order) {
          const b = document.createElement('button'); b.textContent = START[i][0] + (START[i][0] === 'Avionics master' ? (i === 4 ? ' (off)' : ' (on)') : ''); b.dataset.i = i;
          b.onclick = () => {
            if (i === st.startIdx || (START[i][0] === START[st.startIdx][0] && START[i][1] === START[st.startIdx][1])) {
              b.disabled = true; b.classList.add('on');
              api.say(`${START[st.startIdx][0]}: ${START[st.startIdx][1]}`, 2.2);
              if (START[st.startIdx][0] === 'Magnetos') st.rpm = 1000;
              st.startIdx++;
            } else { st.miss = (st.miss || 0) + 1; api.say(st.miss >= 2 ? `Next is: ${START[st.startIdx][0]}` : 'Not yet. What has to happen before that?', 2.4, true); }
            if (b.disabled) st.miss = 0;
          };
          row.appendChild(b);
        }
      }
    };
    return {
      update(dt) {
        const v = st.v;
        if (st.mode === 'ground') {
          api.setPose(PARK.n, PARK.e, groundUp(api, PARK.n, PARK.e), PARK.hdg, 0, 0);
          api.ac.setControls({rpm: st.rpm}, dt);
          api.setFrame({ias: 0, pitch: 0, roll: 0, alt: 645, agl: 0, vs: 0, hdg: PARK.hdg, turn: 0, ball: 0, rpm: st.rpm, flaps: 0, g: 1, thr: 0.1, n: PARK.n, e: PARK.e, up: 0});
          return;
        }
        const hdgTrue = (v.hdg + MAG) % 360;
        const turn = v.ias > 20 ? (1091 * Math.tan(v.bank * Math.PI / 180)) / v.ias : 0;
        api.setPose(N, E, (v.alt - 640) / FT, hdgTrue, v.pitch, v.bank);
        api.ac.setControls({pitch: 0, roll: 0, yaw: v.slip, rpm: 2300}, dt);
        api.setFrame({ias: v.ias, pitch: v.pitch, roll: v.bank, alt: v.alt, agl: v.alt - 640, vs: v.vs, hdg: hdgTrue, turn, ball: -v.slip * 0.8, rpm: 2300, flaps: 0, g: 1, thr: 0.7, n: N, e: E, up: 0, stall: v.ias < 48});
        st.turn = turn;
      },
    };
  },
  steps: [
    {title: 'The six-pack', enter: (api) => { api.state.goAir(); api.state.show(['ias', 'pitch', 'bank']); },
      body: 'The six main flight instruments sit in front of the left seat in a standard layout. Top row: airspeed, attitude, altitude. Bottom row: turn coordinator, heading, vertical speed.',
      rows: [['Pitot-static', 'Airspeed · Altimeter · Vertical speed'], ['Gyroscopic', 'Attitude · Heading · Turn coordinator']],
      why: 'Outside references come first, but the instruments confirm what you see. Drag to look around the cockpit; double-click to come back to the panel.'},
    {title: 'Airspeed indicator', enter: (api) => api.state.show(['ias']),
      body: 'The coloured arcs are limits. Fly in the green; the yellow arc is for smooth air only.',
      rows: [['White arc 40–85 kt', 'flaps may be extended'], ['Green arc 48–129 kt', 'normal operating range'], ['Yellow arc 129–163 kt', 'caution: smooth air only'], ['Red line 163 kt', 'never exceed (VNE)']],
      task: 'Move the airspeed into the yellow arc.', done: (api) => api.state.v.ias > 129 && api.state.v.ias < 163,
      trap: 'Taking these numbers as fixed for every C172. Always use the POH for the airplane you fly.'},
    {title: 'Attitude indicator', enter: (api) => api.state.show(['pitch', 'bank']),
      body: 'The attitude indicator shows pitch and bank against an artificial horizon. The little airplane is you; the sky (blue) and ground (brown) move behind it.',
      task: 'Bank 30° to the left.', done: (api) => Math.abs(api.state.v.bank + 30) <= 2,
      why: 'Each mark at the top is a bank angle: 10, 20, 30, then 60. Compare the instrument with the real horizon out of the windscreen.'},
    {title: 'Altimeter', enter: (api) => api.state.show(['alt']),
      body: 'The long needle shows hundreds of feet, the short needle thousands. Set the local altimeter setting in the Kollsman window before every flight.',
      task: 'Set the airplane at 3,500 ft.', done: (api) => Math.abs(api.state.v.alt - 3500) <= 20,
      predict: {q: 'On the ground at Denton, the altimeter is set correctly. What should it read?', options: ['About 640 ft (field elevation)', '0 ft', '1,443 ft (pattern altitude)'], answer: 0,
        reveal: 'Field elevation, about 640 ft at KDTO. If it is more than 75 ft out, the altimeter should not be relied on.'}},
    {title: 'Turn coordinator', enter: (api) => api.state.show(['ias', 'bank', 'slip']),
      body: 'The little airplane shows the rate of turn. Lined up with the lower wing mark is a standard-rate turn: 3° per second, a full circle in 2 minutes. The ball shows whether the turn is coordinated: "step on the ball".',
      task: 'Make a standard-rate turn (2.7–3.3° per second) with the ball centred.', done: (api) => { const s = api.state; return Math.abs(Math.abs(s.turn || 0) - 3) <= 0.3 && Math.abs(s.v.slip) < 0.05; },
      why: 'The bank you need for standard rate depends on airspeed: a rule of thumb is 10% of the airspeed plus 7 (about 15° at 90 knots).'},
    {title: 'Heading indicator', enter: (api) => api.state.show(['hdg']),
      body: 'The heading indicator is easy to read but it drifts. Check it against the magnetic compass in straight and level flight about every 15 minutes.',
      task: 'Turn to a heading of 270 (west).', done: (api) => api.state.v.hdg === 270},
    {title: 'Vertical speed indicator', enter: (api) => api.state.show(['vs', 'pitch']),
      body: 'The VSI shows the rate of climb or descent in feet per minute. It lags a few seconds behind, so use it to confirm a trend, not to chase.',
      task: 'Set a 500 fpm climb.', done: (api) => api.state.v.vs === 500},
    {title: 'Engine start', view: 'free', enter: (api) => { api.state.goGround(); api.state.show(['start']); api.focus([0, 0.3, 0], [8, 3.5, -11]); },
      body: 'Back on the ramp. Starting the engine always follows the checklist, item by item, read out loud. Click the items in the right order.',
      task: 'Complete the start flow.', done: (api) => api.state.startIdx >= START.length,
      trap: 'Starting without looking outside and calling "Clear prop!". Look all around the propeller arc first.',
      why: 'This is a generic C172 flow for practice. The academy checklist is the one you use in the airplane.'},
  ],
  quiz: [
    {q: 'Which instruments work from the pitot-static system?', options: ['Airspeed, altimeter, vertical speed', 'Attitude, heading, turn coordinator', 'Airspeed, attitude, heading'], answer: 0, why: 'These three use pitot (ram) and static pressure.'},
    {q: 'What does the green arc on the airspeed indicator show?', options: ['Normal operating range', 'Flap operating range', 'Smooth air only', 'Never exceed'], answer: 0, why: 'Green is the normal operating range; white is the flap range.'},
    {q: 'In a turn the ball is to the right. What do you do?', options: ['Add right rudder', 'Add left rudder', 'Bank more', 'Reduce power'], answer: 0, why: '"Step on the ball": right rudder brings it back to the centre.'},
    {q: 'What do you do just before engaging the starter?', options: ['Look around and call "Clear prop!"', 'Turn on the avionics', 'Set full throttle', 'Lean the mixture'], answer: 0, why: 'Make sure nobody is near the propeller; avionics stay off for the start.'},
  ],
};
