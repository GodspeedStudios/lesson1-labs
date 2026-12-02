// Lab 2: Preflight walk-around (explore). Click the gold hotspots station by station. Draft for CFI review:
// confirm every item against the academy checklist and the fleet POH.
import {hotspot, PARK, groundUp} from './util.js';

const STATIONS = {
  cabin: {at: [0.05, 0.15, -0.66], cam: [-2.5, 1.2, -5.5], tgt: [0.1, 0.2, -0.5]},
  fuel: {at: [-0.2, 0.72, -1.9], cam: [-3.5, 0.6, -5.5], tgt: [-0.2, 0.6, -2.0]},
  pitot: {at: [0.15, 0.74, -2.55], cam: [1.8, -0.4, -4.6], tgt: [0.1, 0.6, -2.5]},
  aileron: {at: [-0.75, 0.88, -3.9], cam: [-4.2, 1.6, -5.5], tgt: [-0.7, 0.8, -3.8]},
  oil: {at: [1.55, 0.45, -0.42], cam: [4.2, 0.9, -3.4], tgt: [1.5, 0.3, -0.3]},
  prop: {at: [2.05, 0.3, 0.0], cam: [6.0, 0.6, 1.5], tgt: [1.8, 0.2, 0.0]},
  tail: {at: [-4.9, 0.6, 0.0], cam: [-9.5, 1.6, 3.2], tgt: [-4.6, 0.4, 0.0]},
  gear: {at: [-0.35, -0.8, 1.26], cam: [1.6, -0.2, 4.4], tgt: [-0.2, -0.7, 1.1]},
};

export default {
  mode: 'explore', item: 'Preflight Inspection · Certificates and Documents · Airworthiness · Airplane Servicing',
  views: ['free', 'cockpit'], defaultView: 'free', freeCam: {target: [0, 0, 0], pos: [-7, 3, -9]},
  hud: [],
  intro: {lead: 'Walk around', emph: 'before every flight', body: 'Follow the gold hotspots around the airplane. At each station, click the hotspot and answer the question. One thing on this airplane is not ready to fly: find it.',
    goals: ['Know what ARROW stands for', 'Recognise good fuel and the right oil level', 'Spot an item that would stop the flight']},
  mount(api) {
    const st = api.state; st.clicked = {};
    api.setPose(PARK.n, PARK.e, groundUp(api, PARK.n, PARK.e), PARK.hdg, 0, 0);
    api.ac.setControls({rpm: 0});
    st.spots = {};
    for (const [k, v] of Object.entries(STATIONS)) {
      const s = hotspot(api, v.at); s.show(false); st.spots[k] = s;
      api.onPick(s, () => { st.clicked[k] = true; api.refresh(); });
    }
    // The planted fault: a red "REMOVE BEFORE FLIGHT" pitot cover streamer under the left wing.
    const {THREE} = api;
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.07), new THREE.MeshStandardMaterial({color: 0xd81a10, roughness: 0.6}));
    flag.position.set(0.12, 0.5, -2.55); api.addToAircraft(flag);
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({color: 0xd81a10}));
    cover.position.set(0.2, 0.68, -2.55); api.addToAircraft(cover);
    const found = () => { if (!st.clicked.pitot) api.say('Found it: the pitot cover is still on. With it on, the airspeed indicator reads zero.', 5); st.clicked.pitot = true; api.refresh(); };
    api.onPick(flag, found);
    api.onPick(cover, found);
    st.goTo = (k) => { for (const [n, s] of Object.entries(st.spots)) s.show(n === k); if (k) api.focus(STATIONS[k].tgt, STATIONS[k].cam); };
    let time = 0;
    return {update(dt) { time += dt; for (const s of Object.values(st.spots)) s.pulse(time); }};
  },
  steps: [
    {title: 'Start with the checklist', enter: (api) => { api.state.goTo(null); api.focus([0, 0, 0], [-7, 3, -9]); },
      body: 'Every preflight follows the academy checklist, in the same order, every time. Walk around the airplane in one direction so nothing is missed.',
      why: 'The preflight is where you decide whether this airplane is airworthy today. You, the pilot in command, make that call.'},
    {title: 'Cabin: the documents', enter: (api) => api.state.goTo('cabin'),
      body: 'Inside the cabin you need the documents that make the airplane legal to fly. Remember them as ARROW.',
      rows: [['A', 'Airworthiness certificate'], ['R', 'Registration'], ['R', 'Radio station licence (only for flights outside the US)'], ['O', 'Operating limitations: the POH/AFM and placards'], ['W', 'Weight and balance data']],
      task: 'Click the hotspot at the cabin door.', done: (api) => !!api.state.clicked.cabin,
      predict: {q: 'Which of these does NOT have to be on board?', options: ['Airworthiness certificate', 'Registration', 'Maintenance logbooks', 'Weight and balance data'], answer: 2,
        reveal: 'The maintenance logbooks stay on the ground, but you check them before the flight for the required inspections (annual, 100-hour, and so on).'}},
    {title: 'Left wing: fuel', enter: (api) => api.state.goTo('fuel'),
      body: 'Check the fuel quantity visually in each tank, then drain a sample from each sump into the fuel tester.',
      task: 'Click the hotspot under the left wing.', done: (api) => !!api.state.clicked.fuel,
      predict: {q: 'Which fuel sample is good for this C172?', options: ['Blue, clear, no water or debris', 'Clear and colourless like water', 'Blue with a bead of water at the bottom', 'Straw-coloured, smells of kerosene'], answer: 0,
        reveal: '100LL avgas is dyed blue. Water sinks to the bottom of the sample; Jet A is straw-coloured and must never go in this engine. Keep sampling until it is clean.'}},
    {title: 'Left wing: aileron and flap', enter: (api) => api.state.goTo('aileron'),
      body: 'Check the hinges, the attachment bolts and that the aileron moves freely and in the correct direction. Look along the flap tracks.',
      task: 'Click the hotspot on the left aileron.', done: (api) => !!api.state.clicked.aileron},
    {title: 'Engine: oil', enter: (api) => api.state.goTo('oil'),
      body: 'Open the oil door and check the dipstick. Look inside the cowling for leaks, loose wires and birds’ nests.',
      task: 'Click the hotspot by the oil door.', done: (api) => !!api.state.clicked.oil,
      predict: {q: 'The dipstick shows 4 quarts. Can you go?', options: ['Yes, there is oil showing', 'No, add oil first'], answer: 1,
        reveal: 'No. The C172S POH says not to operate on less than 5 quarts (8 quart sump). Check the POH for your aircraft and the academy minimum.'}},
    {title: 'Propeller and nose', enter: (api) => api.state.goTo('prop'),
      body: 'Run your eyes along the propeller for nicks and cracks, check the spinner is secure, the nose strut is properly extended and the nose tyre is in good shape.',
      task: 'Click the hotspot on the propeller.', done: (api) => !!api.state.clicked.prop,
      trap: 'Treating the propeller as if the engine cannot start. Always stay clear of the propeller arc.'},
    {title: 'Tail', enter: (api) => api.state.goTo('tail'),
      body: 'Elevator and rudder: hinges, bolts, cables, free movement. Check the control lock and any gust locks have been removed.',
      task: 'Click the hotspot on the tail.', done: (api) => !!api.state.clicked.tail},
    {title: 'Main gear and tyres', enter: (api) => api.state.goTo('gear'),
      body: 'Tyre inflation and wear, brake lines, the gear legs. And check the chocks and tie-downs are removed before you get in.',
      task: 'Click the hotspot on the right main wheel.', done: (api) => !!api.state.clicked.gear},
    {title: 'Find the problem', enter: (api) => { api.state.goTo(null); api.focus([0, 0.3, -1.2], [-4.5, 1.2, -7]); },
      body: 'One thing on this airplane would make the airspeed indicator read zero on the takeoff roll. Look around the airplane (drag to orbit) and click it.',
      task: 'Find and click the item that is not ready for flight.', done: (api) => !!api.state.clicked.pitot,
      why: 'Covers, plugs and tie-downs are easy to miss when you are in a hurry. Look at every opening on the airplane.'},
  ],
  quiz: [
    {q: 'What does the W in ARROW stand for?', options: ['Weather report', 'Weight and balance data', 'Wing inspection', 'Wheel chocks'], answer: 1, why: 'Weight and balance data must be on board.'},
    {q: 'What colour is 100LL avgas?', options: ['Clear', 'Blue', 'Green', 'Red'], answer: 1, why: '100LL is dyed blue.'},
    {q: 'You find water in a fuel sample. What do you do?', options: ['Fly anyway', 'Keep sampling until the fuel is clean', 'Add more fuel', 'Ignore it if it is small'], answer: 1, why: 'Keep draining until no water remains; if it will not clear, do not fly and tell maintenance.'},
    {q: 'What would a pitot cover left in place cause?', options: ['No airspeed indication', 'No altimeter', 'Engine failure', 'No radio'], answer: 0, why: 'The airspeed indicator needs ram air from the pitot tube.'},
  ],
};
