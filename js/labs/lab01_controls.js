// Lab 1: The airplane and its controls (explore). The aircraft hangs in the sky above KDTO; the student moves
// the controls and the airplane responds slowly so cause and effect are easy to see. Draft text for CFI review.
import {makeAxes} from '../core/overlays.js';

const N = 900, E = -2500, UP = 450;   // a spot west of the airport, 1,500 ft above the ground
export default {
  mode: 'explore', item: 'Operation of Systems · Flight controls',
  views: ['free', 'cockpit'], defaultView: 'free', freeCam: {target: [-2.3, 0.3, 1.9], pos: [-10, 4, -12]},
  toggles: [{id: 'axes', label: 'Axes'}], defaultToggles: ['axes'],
  hud: ['pitch', 'bank', 'hdg'],
  intro: {lead: 'Three axes,', emph: 'three controls', body: 'The airplane is frozen in the air over Denton so you can see exactly what each control does. Use the yoke pad, rudder and trim at the bottom of the screen.',
    goals: ['Name the three axes and the control for each', 'Explain adverse yaw and why you use rudder with aileron', 'Know what trim and flaps do']},
  mount(api) {
    const {THREE, ac, state: st} = api;
    st.att = {hdg: 0, pitch: 0, roll: 0}; st.in = {pitch: 0, roll: 0, yaw: 0}; st.trim = 0; st.flaps = 0; st.adverse = false;
    st.seen = {pull: false, push: false, rollR: false, rollL: false, rud: false, trim: false, flaps: false, adverse: false};
    const axes = makeAxes(); api.addToAircraft(axes);
    api.onAxes = (on) => { axes.visible = on; };
    const yoke = api.dock.pad('Yoke', 'Drag: down = pull back, sideways = turn', (x, y) => { st.in.roll = x; st.in.pitch = y; });
    api.dock.slider('Rudder pedals', -1, 1, 0.05, 0, (v) => (Math.abs(v) < 0.05 ? 'centred' : v > 0 ? `right ${Math.round(v * 100)}%` : `left ${Math.round(-v * 100)}%`), (v) => { st.in.yaw = v; });
    api.dock.slider('Elevator trim', -1, 1, 0.05, 0, (v) => (Math.abs(v) < 0.05 ? 'neutral' : v > 0 ? 'nose up' : 'nose down'), (v) => { st.trim = v; if (Math.abs(v) > 0.3) st.seen.trim = true; });
    api.dock.buttons('Flaps', {0: '0°', 10: '10°', 20: '20°', 30: '30°'}, 0, (v) => { st.flaps = +v; if (+v > 0) st.seen.flaps = true; });
    const lvl = api.dock.html('<label>Reset</label><div class="row"><button id="lvl">Level the airplane</button></div>');
    lvl.querySelector('#lvl').onclick = () => { st.att = {hdg: st.att.hdg, pitch: 0, roll: 0}; };
    const D = Math.PI / 180;
    return {
      update(dt) {
        const a = st.att, i = st.in;
        // illustrative response: slow and steady so it is easy to follow
        a.pitch = Math.max(-25, Math.min(25, a.pitch + (i.pitch * 14 + st.trim * 2) * dt));
        a.roll = Math.max(-60, Math.min(60, a.roll + i.roll * 28 * dt));
        let yawRate = i.yaw * 12 + (st.adverse ? -i.roll * 8 : 0) + Math.sin(a.roll * D) * 6;
        a.hdg = (a.hdg + yawRate * dt + 360) % 360;
        if (i.pitch > 0.5) st.seen.pull = true; if (i.pitch < -0.5) st.seen.push = true;
        if (a.roll > 20) st.seen.rollR = true; if (a.roll < -20) st.seen.rollL = true;
        if (Math.abs(i.yaw) > 0.5) st.seen.rud = true;
        if (st.adverse && i.roll > 0.5 && Math.abs(i.yaw) < 0.1) st.seen.adverse = true;
        api.setPose(N, E, UP, a.hdg, a.pitch, a.roll);
        ac.setControls({pitch: i.pitch, roll: i.roll, yaw: i.yaw, flaps: st.flaps, trim: st.trim, rpm: 2300}, dt);
        api.setFrame({ias: 95, pitch: a.pitch, roll: a.roll, alt: 2140, agl: 1500, vs: a.pitch * 60, hdg: a.hdg, turn: yawRate, ball: st.adverse ? -i.roll * 0.6 + i.yaw * 0.6 : 0, rpm: 2300, flaps: st.flaps, g: 1, thr: 0.7, n: N, e: E, up: UP});
        void yoke; void THREE;
      },
    };
  },
  onToggle(api, id, on) { if (id === 'axes') api.onAxes?.(on); },
  steps: [
    {title: 'Meet the C172', body: 'An airplane moves around three axes, all through its centre of gravity. Each control turns it around one axis.',
      rows: [['Longitudinal axis (nose to tail)', 'Roll: ailerons'], ['Lateral axis (wingtip to wingtip)', 'Pitch: elevator'], ['Vertical axis', 'Yaw: rudder']],
      why: 'Every manoeuvre you fly is a mix of these three. Knowing which control moves which axis makes every later lesson easier.'},
    {title: 'Elevator: pitch', body: 'The elevator is the moving part of the horizontal tail. Pulling the yoke back raises the elevator, the tail goes down and the nose goes up.',
      task: 'Pull the yoke back (drag the yoke pad down), then push it forward.', done: (api) => api.state.seen.pull && api.state.seen.push,
      trap: 'Thinking the elevator makes you climb. It changes the pitch attitude and angle of attack; whether you climb depends on power too (Lab 7).'},
    {title: 'Ailerons: roll', body: 'Turn the yoke right: the right aileron goes up and the left aileron goes down. The left wing makes more lift, the right wing less, and the airplane rolls right.',
      task: 'Roll right past 20°, then roll left past 20°.', done: (api) => api.state.seen.rollR && api.state.seen.rollL},
    {title: 'Rudder: yaw', body: 'The rudder pedals swing the rudder left or right and yaw the nose. On the ground they also steer the nosewheel.',
      task: 'Push full right or left rudder.', done: (api) => api.state.seen.rud,
      why: 'You do not turn an airplane with the rudder. You bank with the ailerons; the rudder keeps the turn coordinated.'},
    {title: 'Adverse yaw', enter: (api) => { api.state.adverse = true; api.state.att.roll = 0; },
      body: 'The down-going aileron makes more lift, and more drag. When you roll right, that extra drag on the left wing pulls the nose left for a moment.',
      predict: {q: 'You roll right with ailerons only, no rudder. Which way does the nose start to swing?', options: ['Left, against the turn', 'Right, into the turn', 'It does not move'], answer: 0,
        reveal: 'Left. That is adverse yaw. You cancel it with rudder in the same direction as the roll: right roll, right rudder.'},
      task: 'Now roll right with no rudder and watch the nose swing left.', done: (api) => api.state.seen.adverse},
    {title: 'Trim', enter: (api) => { api.state.adverse = false; },
      body: 'The trim wheel sets the elevator so the airplane holds an attitude by itself. Pitch to the attitude you want, then trim away the pressure.',
      task: 'Move the trim to nose up or nose down and watch the elevator.', done: (api) => api.state.seen.trim,
      trap: 'Flying with the trim instead of the yoke. Fly the attitude first, then trim.'},
    {title: 'Flaps', body: 'Flaps change the shape of the wing: more lift and more drag. They let you fly slower and descend more steeply without gaining speed, which is why you use them to land.',
      task: 'Select some flap and watch the flaps slide back and down.', done: (api) => api.state.seen.flaps,
      rows: [['10°', 'mostly more lift'], ['20–30°', 'more lift and a lot more drag']]},
  ],
  quiz: [
    {q: 'Which control rolls the airplane around its longitudinal axis?', options: ['Elevator', 'Ailerons', 'Rudder', 'Flaps'], answer: 1, why: 'The ailerons roll the airplane around the nose-to-tail axis.'},
    {q: 'You pull the yoke back. What does the elevator do?', options: ['Moves up, nose goes up', 'Moves down, nose goes up', 'Moves up, nose goes down', 'Nothing'], answer: 0, why: 'Elevator up pushes the tail down, so the nose pitches up.'},
    {q: 'You roll left with ailerons alone. Which way does the nose first yaw?', options: ['Left', 'Right'], answer: 1, why: 'Adverse yaw pulls it right, against the turn. Add left rudder with left aileron.'},
    {q: 'What do flaps do?', options: ['Add lift and drag', 'Add only drag', 'Steer the airplane', 'Hold the attitude for you'], answer: 0, why: 'More lift and more drag: slower, steeper approaches.'},
  ],
};
