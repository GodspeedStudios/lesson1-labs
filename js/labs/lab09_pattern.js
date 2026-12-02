// Lab 9: Traffic pattern, approach and landing (replay). Draft text for CFI review.
import {RWY} from '../sim/kdto.js';

function patternOverlays(api) {
  const {THREE, W} = api, st = api.state;
  if (st.built) return; st.built = true;
  const R = RWY['36L'], lab = (t, n, e, up) => { const l = api.label(t, {size: 0.03}); l.position.copy(W(n, e, up)); api.add(l); return l; };
  st.labels = [lab('Downwind · 1,443 ft', 200, -1460, 260), lab('Abeam the numbers', -783, -1460, 280),
    lab('Base', -2150, -800, 190), lab('Final', -1600, -170, 120), lab('Runway 36L', 0, -150, 30)];
  // 3-degree glidepath to the PAPI aim point (300 m past the threshold)
  const pts = [];
  for (let a = 300; a >= -3200; a -= 100) { const [n, e] = R.at(a); pts.push(W(n, e, (300 - a) * Math.tan(3 * Math.PI / 180))); }
  st.glide = api.dashed(pts, 0xffffff, 25, 15, 0.7); api.add(st.glide);
  // ring that marks the aircraft in the overhead view
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.strokeStyle = '#FFB600'; g.lineWidth = 6; g.beginPath(); g.arc(32, 32, 24, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  st.ring = new THREE.Sprite(new THREE.SpriteMaterial({map: t, sizeAttenuation: false, depthTest: false, transparent: true, fog: false}));
  st.ring.scale.setScalar(0.035); st.ring.renderOrder = 40; api.add(st.ring);
  api.setLayer = (id, on) => { if (id === 'pattern') st.labels.forEach((l) => { l.visible = on; }); if (id === 'glide') st.glide.visible = on; };
}

export default {
  mode: 'replay', scenario: 'pattern', item: 'Normal Approach and Landing', defaultVariant: 'normal',
  variants: {normal: 'Stable approach (correct)', high: 'Too high on final', low: 'Too low on final', fast: 'Too fast on final (78 kt)'},
  views: ['top', 'chase', 'cockpit', 'side', 'tower'], defaultView: 'top', chaseOffset: [24, 6, 12], sideDist: 35,
  topCam: {center: [-650, -350], height: 5600, follow: false},
  toggles: [{id: 'pattern', label: 'Pattern'}, {id: 'glide', label: 'Glidepath'}, {id: 'trail', label: 'Flight path'}],
  defaultToggles: ['pattern', 'glide', 'trail'],
  hud: ['ias', 'agl', 'vs', 'flaps', 'rpm', 'papi'],
  markers: ['abeam', 'base', 'final', 'flare', 'td'],
  intro: {lead: 'Downwind to touchdown,', emph: 'runway 36L', body: 'A left-hand pattern for runway 36L at Denton, from mid-downwind at 1,443 ft to the rollout. Watch it from overhead, from the cockpit and from the tower.',
    goals: ['Name the pattern legs and what happens on each', 'Read the PAPI', 'Describe a stable approach and the flare']},
  onRecording(api) { patternOverlays(api); },
  onToggle(api, id, on) { api.setLayer?.(id, on); },
  update(api, f) { const st = api.state; if (st.ring) { st.ring.position.copy(api.W(f.n, f.e, f.up)); st.ring.visible = true; } },
  steps: [
    {at: 'start', title: 'Left downwind, runway 36L', view: 'top',
      body: 'We join mid-downwind, flying south parallel to the runway, about 0.7 nm west of it, at the pattern altitude of 1,443 ft and 85 knots.',
      rows: [['Before-landing checklist', 'Fuel selector BOTH · mixture RICH · landing light ON (use the academy checklist)'], ['Pattern altitude', '1,443 ft MSL (about 800 ft above the field)']],
      why: 'Doing the checklist early on downwind leaves you free to fly the approach.'},
    {at: 'abeam', title: 'Abeam the numbers', body: 'When the runway numbers are off the left wing: power back to about 1,500 RPM, flaps 10°, slow to 80 knots and start down.',
      trap: 'Turning base too early or too late. Wait until the runway threshold is about 45° behind your left shoulder.'},
    {at: 'base', title: 'Base leg', view: 'chase', body: 'Turn left onto base. Flaps 20°, 70 knots. Keep looking at the runway: you are judging when to turn final.',
      why: 'A shallow, coordinated turn (no more than 30° of bank) close to the ground leaves plenty of margin over the stall.'},
    {at: 'final', title: 'Final approach', view: 'cockpit',
      body: 'Flaps 30° and 65 knots. The PAPI on the left of the runway tells you whether you are on the 3° glidepath.',
      predict: {q: 'The PAPI shows three white lights and one red. What does it mean?', options: ['Slightly high', 'On the glidepath', 'Slightly low', 'Well below the glidepath'], answer: 0,
        reveal: 'Slightly high. Two white and two red is on the glidepath. More white is higher, more red is lower; four red means you are well below it.'}},
    {at: '500', title: 'Is the approach stable?', view: 'cockpit',
      body: 'By 500 ft above the runway the approach should be stable. If any of these is wrong and you cannot fix it quickly, go around.',
      rows: [['Speed', '65 knots, give or take 5'], ['Glidepath', 'PAPI two white, two red'], ['Lined up', 'on the centreline'], ['Configuration', 'flaps 30°, checklist done']]},
    {at: 'flare', title: 'The flare', view: 'side', speed: 0.5,
      body: 'Over the threshold: power to idle. Look at the far end of the runway and raise the nose gradually to stop the descent. Hold it off and let the speed bleed away.',
      trap: 'Flaring too high (the airplane floats then drops) or not at all (the nosewheel hits first). Watch the slow-motion replay.'},
    {at: 'td', title: 'Touchdown on the main wheels', speed: 1, body: 'The airplane settles onto the main wheels, nose high, at about 48 knots. Keep the nose off for a moment, then lower it gently.',
      why: 'Landing on the mains with the nose up uses the slowest possible speed and keeps the load off the nosewheel.'},
    {at: 'stop', title: 'Rollout', view: 'chase', body: 'Keep straight with the rudder, power idle, brake gently to taxi speed, then clear the runway.'},
  ],
  summary: {title: 'Pattern, approach and landing', body: 'Downwind at 1,443 ft → abeam: 1,500 RPM, flaps 10 → base: flaps 20, 70 kt → final: flaps 30, 65 kt, PAPI two white two red → stable by 500 ft → flare and land on the mains. Try the What if? approaches.'},
  variantNotes: {
    high: {title: 'Too high on final', body: 'The PAPI shows three or four white. Aiming too far down the runway means touching down long: here almost 700 m past the threshold instead of about 300. On a short runway that may be all you have.'},
    low: {title: 'Too low on final', body: 'Three or four red PAPI lights. Dragging the airplane in low and slow over obstacles leaves no margin: here it only just reaches the runway. Add power and fix it early, or go around.'},
    fast: {title: 'Too fast on final (78 kt)', body: 'The extra speed has to go somewhere: the airplane floats in ground effect and lands about 100 m further down the runway, with a greater chance of bouncing.'},
  },
  callouts: {abeam: 'Power 1,500 · flaps 10', base: 'Turn base · flaps 20', final: 'Final · flaps 30 · 65 kt', flare: 'Idle · flare', td: 'Touchdown'},
  quiz: [
    {q: 'What is the pattern altitude at KDTO?', options: ['1,000 ft MSL', '1,443 ft MSL', '2,000 ft MSL', '800 ft MSL'], answer: 1, why: '1,443 ft MSL, about 800 ft above the field.'},
    {q: 'The PAPI shows four red lights. What do you do?', options: ['Nothing, you are on the glidepath', 'Add power and correct, or go around', 'Push the nose down', 'Extend more flap'], answer: 1, why: 'Four red means well below the glidepath: correct now with power, or go around.'},
    {q: 'When do you turn base?', options: ['Abeam the numbers', 'When the threshold is about 45° behind you', 'Over the runway', 'At 500 ft'], answer: 1, why: 'Abeam the numbers you start the descent; turn base when the threshold is about 45° behind.'},
    {q: 'What is the final approach speed with flaps 30 in this lesson?', options: ['55 kt', '65 kt', '74 kt', '85 kt'], answer: 1, why: '65 knots, give or take 5.'},
  ],
};
