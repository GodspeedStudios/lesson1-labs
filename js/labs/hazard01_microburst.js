// Flight Hazards, lab 1: Microburst on short final (replay). Rebuilt from the Windshear Lab prototype on the shared
// KDTO scene and C172: the flight is the C172 flight model flying a 3 deg approach to 36L through an Oseguera-Bowles
// microburst. Draft text for CFI review: check against FAA AC 00-54 (Pilot Windshear Guide), AIM chapter 7 and
// FAA-H-8083-28 (Aviation Weather Handbook), and against academy go-around procedures.
import * as THREE from 'three';
import {MB, STRENGTHS, STRENGTH_LABELS, wind, toWorld, toApproach, R36L} from '../sim/microburst.js';

const D2R = Math.PI / 180;
const TAN3 = Math.tan(3 * D2R);
const ft = (feet) => `${Math.round(feet / 5) * 5} ft`;

// ------------------------------------------------------------------------------------------------ visuals
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function puffTexture(R) {
  const c = mkCanvas(128, 128), g = c.getContext('2d');
  for (let i = 0; i < 28; i++) {
    const a = R() * Math.PI * 2, d = R() * 34, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 18 + R() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function rainTexture(R) {
  const c = mkCanvas(256, 512), g = c.getContext('2d');
  for (let i = 0; i < 700; i++) {
    const x = R() * 256, y = R() * 512, len = 20 + R() * 50;
    g.strokeStyle = `rgba(230,236,242,${0.12 + R() * 0.35})`; g.lineWidth = 1 + R();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y + len); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// The storm, built in a local frame centred on the microburst: x along the approach, y up, z right of centreline.
function makeStorm(R) {
  const grp = new THREE.Group(), puff = puffTexture(R), rad = MB.R;
  const cloud = (x, y, z, scale, color, opacity) => {
    const m = new THREE.SpriteMaterial({map: puff, color, transparent: true, opacity, depthWrite: false, rotation: R() * 6.28});
    const s = new THREE.Sprite(m); s.position.set(x, y, z); s.scale.setScalar(scale); grp.add(s);
  };
  const lerpCol = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
  for (let i = 0; i < 80; i++) {                                    // dark base
    const a = R() * 6.28, d = Math.sqrt(R()) * 3400;
    cloud(Math.cos(a) * d, 1450 + R() * 550, Math.sin(a) * d, 1500 + R() * 900, lerpCol('#3c444c', '#5a626b', R()), 0.95);
  }
  for (let i = 0; i < 60; i++) {                                    // towering body
    const h = 2000 + R() * 5600, t = (h - 2000) / 5600, a = R() * 6.28, d = Math.sqrt(R()) * (2000 - 600 * t);
    cloud(Math.cos(a) * d, h, Math.sin(a) * d, 1700 + R() * 900, lerpCol('#6a727b', '#cdd3d9', t), 0.9);
  }
  for (let i = 0; i < 45; i++) {                                    // anvil, drifting downwind
    const a = R() * 6.28, d = Math.sqrt(R()) * 5600;
    cloud(1500 + Math.cos(a) * d * 1.3, 7400 + R() * 1200, Math.sin(a) * d, 2300 + R() * 1100, lerpCol('#aeb6bf', '#d6dbe0', R()), 0.85);
  }
  const shafts = [[0.85, 1.3, [10, 2]], [0.55, 0.95, [7, 1.6]]].map(([top, bottom, rep]) => {
    const t = rainTexture(R); t.repeat.set(...rep);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad * top, rad * bottom, 1600, 48, 1, true),
      new THREE.MeshBasicMaterial({map: t, color: 0xaab4bf, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide}));
    m.position.set(0, 800, 0); grp.add(m); return m;
  });
  return {
    group: grp,
    setStrength(lam) { for (const s of shafts) s.material.opacity = 0.2 + lam * 2.6; },
    update(dt) { shafts.forEach((s, i) => { s.material.map.offset.y += dt * (0.9 + i * 0.4); }); },
  };
}

// "Show the air": particles carried by the wind (sped up 5x), and wind arrows in the vertical plane of the approach.
function makeAir(R) {
  const grp = new THREE.Group(); grp.visible = false;
  const N = 2000, rad = MB.R, span = 3 * rad, EXAG = 5;
  const pos = new Float32Array(N * 3), colr = new Float32Array(N * 3), age = new Float32Array(N);
  let lam = STRENGTHS.strong;
  const W = (x, h, z) => wind(x + MB.xc, h, z, lam);              // local x is measured from the microburst centre
  const spawn = (i) => {   // most start in the downdraft core aloft, so together they trace the shape of the microburst
    if (R() < 0.75) {
      const a = R() * 6.28, d = Math.sqrt(R()) * rad * 0.8;
      pos[i * 3] = Math.cos(a) * d; pos[i * 3 + 1] = 350 + R() * 450; pos[i * 3 + 2] = Math.sin(a) * d * 0.6;
    } else {
      pos[i * 3] = (R() * 2 - 1) * span; pos[i * 3 + 1] = 3 + R() * 300; pos[i * 3 + 2] = (R() * 2 - 1) * 450;
    }
    age[i] = 8 + R() * 30;
  };
  for (let i = 0; i < N; i++) spawn(i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({size: 3, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, fog: false}));
  points.frustumCulled = false; grp.add(points);

  let arrows = null, arrowsOn = true;   // arrows sit in the vertical plane of the approach: hidden from the cockpit, where that plane is edge-on
  const arrowMat = new THREE.LineBasicMaterial({color: 0xffb600, transparent: true, opacity: 0.85, fog: false});
  function buildArrows() {
    if (arrows) { grp.remove(arrows); arrows.geometry.dispose(); }
    const v = [];
    for (let x = -span; x <= span; x += 130) for (const h of [25, 80, 160, 260, 380, 520]) {
      const [u, w] = W(x, h, 0), k = 9;
      if (Math.hypot(u, w) < 0.6) continue;
      const ex = x + u * k, ey = h + w * k, a = Math.atan2(w, u), hl = Math.min(20, Math.hypot(u, w) * k * 0.35);
      v.push(x, h, 0, ex, ey, 0);
      for (const s of [-1, 1]) v.push(ex, ey, 0, ex - Math.cos(a + s * 0.45) * hl, ey - Math.sin(a + s * 0.45) * hl, 0);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    arrows = new THREE.LineSegments(g, arrowMat); arrows.frustumCulled = false; arrows.visible = arrowsOn; grp.add(arrows);
  }
  buildArrows();
  return {
    group: grp,
    setStrength(l) { lam = l; buildArrows(); },
    setArrows(on) { arrowsOn = on; if (arrows) arrows.visible = on; },
    update(dt) {
      for (let i = 0; i < N; i++) {
        const o = i * 3, [u, w, v] = W(pos[o], pos[o + 1], pos[o + 2]);
        pos[o] += u * dt * EXAG; pos[o + 1] += w * dt * EXAG; pos[o + 2] += v * dt * EXAG; age[i] -= dt;
        if (pos[o + 1] < 3 || age[i] < 0 || Math.abs(pos[o]) > span || Math.abs(pos[o + 2]) > 600) spawn(i);
        const down = Math.min(1, Math.max(0, -w / 8));       // sinking air shows blue, sideways air white
        colr[o] = 0.95 - 0.6 * down; colr[o + 1] = 0.97 - 0.32 * down; colr[o + 2] = 1;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    },
  };
}

// Storm light: a darker, greyer sky while this lab is open. Restored on exit.
function stormMood(scene) {
  const sky = scene.children.find((o) => o.material?.uniforms?.top);
  const hemi = scene.children.find((o) => o.isHemisphereLight), sun = scene.children.find((o) => o.isDirectionalLight);
  const saved = {bg: scene.background?.clone(), fog: scene.fog?.color.clone(), dens: scene.fog?.density,
    top: sky?.material.uniforms.top.value.clone(), hor: sky?.material.uniforms.horizon.value.clone(), hemi: hemi?.intensity, sun: sun?.intensity};
  const horizon = new THREE.Color('#9aa4ad');
  if (scene.background?.isColor) scene.background.copy(horizon);
  if (scene.fog) { scene.fog.color.copy(horizon); scene.fog.density = 0.00007; }
  if (sky) { sky.material.uniforms.top.value.set('#56616d'); sky.material.uniforms.horizon.value.copy(horizon); }
  if (hemi) hemi.intensity = 1.25; if (sun) sun.intensity = 0.9;
  return () => {
    if (saved.bg && scene.background?.isColor) scene.background.copy(saved.bg);
    if (scene.fog) { scene.fog.color.copy(saved.fog); scene.fog.density = saved.dens; }
    if (sky) { sky.material.uniforms.top.value.copy(saved.top); sky.material.uniforms.horizon.value.copy(saved.hor); }
    if (hemi) hemi.intensity = saved.hemi; if (sun) sun.intensity = saved.sun;
  };
}

// ------------------------------------------------------------------------------------------------ outcome text
function outcomeText(rec) {
  const r = rec.result, o = r.outcome;
  if (o.type === 'crashed') {
    const short = Math.max(0, -o.along * 3.28084);
    return {title: 'The aircraft hit the ground', bad: true,
      body: `${short > 0 ? `It struck the ground ${Math.round(short / 10) * 10} ft short of the runway` : 'It struck the ground'}, sinking at ${Math.round(-o.sink / 10) * 10} fpm.`
        + (r.variant === 'handsoff' ? ' Nobody added power or went around. Left alone, the airplane holds its airspeed by giving up height: as the headwind died away and the air sank, the nose dropped and it flew into the ground.' : '')};
  }
  if (o.type === 'landed') return {title: 'Landed, this time', body: `The aircraft reached the runway. Its lowest point on the way was ${ft(r.minAgl)} above the ground. That was luck, not a plan.`};
  if (!r.ga) return {title: 'Flew through it', body: `The lowest point was ${ft(r.minAgl)} above the ground.`};
  const lost = r.ga ? Math.max(0, r.ga.agl - r.minAgl) : 0;
  return {title: 'Climbed away',
    body: `The go-around started at ${ft(r.ga.agl)}. Cue: ${r.ga.reason.toLowerCase()}. Even at full power the aircraft then lost about ${ft(lost)}: its lowest point was ${ft(r.minAgl)} above the ground.`};
}
const TAKEAWAY = 'The best defence is avoidance. Microbursts seldom last more than about 15 minutes, so holding or diverting costs little.';

// ------------------------------------------------------------------------------------------------ the lab
export default {
  mode: 'replay', scenario: 'microburst', item: 'Windshear · Microbursts · Go-around',
  defaultVariant: 'early', variantsLabel: 'Who is flying',
  variants: {early: 'Go around at the first sign (correct)', late: 'Press on, go around late', handsoff: 'Nobody touches the controls'},
  options: {strength: {label: 'Storm strength', values: STRENGTH_LABELS, default: 'strong'}},
  defaultSpeed: 2,
  views: ['chase', 'storm', 'cockpit', 'side'], defaultView: 'chase', chaseOffset: [26, 8, 16], sideDist: 70,
  orbitViews: (() => {
    const [tn, te] = toWorld(MB.xc + 400, 0), [pn, pe] = toWorld(MB.xc + 400, 4300);
    return {storm: {target: [tn, te, 300], pos: [pn, pe, 420], fov: 42, min: 200, max: 30000}};
  })(),
  toggles: [{id: 'air', label: 'Show the air'}, {id: 'glide', label: 'Glidepath'}, {id: 'trail', label: 'Flight path'}],
  defaultToggles: ['glide', 'trail'],
  hud: ['ias', 'vs', 'agl', 'wind', 'down', 'papi'],
  markers: ['headwind', 'ga', 'downdraft', 'tailwind', 'impact', 'td'],
  callouts: {ga: 'Go around!', impact: 'Impact', td: 'Touchdown'},
  intro: {lead: 'A thunderstorm sits over', emph: 'the approach.',
    body: 'You are on a 3° approach to runway 36L at Denton in the academy C172, flaps 20, 65 knots. Rain is falling from a storm just short of the runway. Watch what the air does to the airplane in three stages, and what the pilot must do at each one.',
    goals: ['Name the three stages of a microburst and what each does to airspeed and height', 'Recognise the first signs and go around early', 'Know why avoiding the storm is the real answer']},

  steps: [
    {at: 'start', title: 'A stable approach',
      body: '65 knots, a 3° glidepath, about 350 feet per minute down. The PAPI shows two white and two red. Ahead, rain is falling from the base of a thunderstorm.',
      rows: [['You see', 'A rain shaft under the storm, close to the approach path.'], ['You do', 'Ask whether you should be here at all. The safest option is to hold or divert until the storm moves off.']],
      why: 'Try Whole storm and Show the air at any point: the yellow arrows are the wind in the plane of the approach.'},
    {at: 'headwind', title: 'Headwind: the airspeed rises', toggles: ['air'],
      rows: [['You see', 'Airspeed climbs past 65 kt with no change of power. The airplane rises above the glidepath and the PAPI turns to three or four white.'],
        ['You feel', 'The airplane balloons and wants to float.']],
      predict: {q: 'Close to a storm, the airspeed rises well above 65 with no change of power. What should you do?',
        options: ['Treat it as the first sign of a microburst and go around', 'Pull the power back to idle and carry on', 'Lower the nose to get back on the glidepath'], answer: 0,
        reveal: 'Go around. An unexplained airspeed gain near a thunderstorm is the first stage of a microburst, not extra performance. Pulling the power off now leaves nothing in reserve for what comes next.'},
      trap: 'Treating the extra airspeed as a gift and pulling the power back to idle to stay on the glidepath.'},
    {at: 'ga', title: 'Go around, early',
      body: 'The pilot does not wait to see what happens next. Full power, and a climb attitude.',
      rows: [['Power', 'Full'], ['Attitude', 'Pitch for a climb, up to just below the stall warning'], ['Flaps', 'Leave them at 20 until the airplane is climbing']],
      why: 'Every foot you have when the downdraft arrives is a foot you can afford to lose. Going around at the first sign starts the climb while the headwind is still helping.'},
    {at: 'downdraft', title: 'Downdraft: the bottom drops out',
      rows: [['You see', 'The climb on the vertical speed indicator fades and turns into a descent, even at full power.'], ['You feel', 'The airplane sinks even with the nose up and full power.']],
      predict: {q: 'Full power and a climb attitude, and the downdraft is getting stronger. What will the vertical speed indicator do?', options: ['Turn from a climb into a descent', 'Keep showing a good climb', 'Settle on level flight'], answer: 0,
        reveal: 'It turns into a descent. Press Continue and watch the VSI. A microburst downdraft can be stronger than a light airplane’s best rate of climb. Keep full power and the climb attitude: the height you started with is what gets you through.'},
      trap: 'Thinking power alone will save an approach that continues. It will not: go around and keep climbing.'},
    {at: 'tailwind', title: 'Tailwind: the airspeed falls away',
      rows: [['You see', 'Airspeed drops fast as the headwind becomes a tailwind. The stall warning may sound.'], ['You feel', 'The controls go soft and the airplane sinks towards the ground.'],
        ['You do', 'Keep full power. Hold a climb attitude just below the stall warning. Don’t lower the nose to chase airspeed this close to the ground.']],
      trap: 'Forgetting that the swing counts twice: 20 kt of headwind becoming 20 kt of tailwind is a 40 kt loss of airspeed.'},
  ],
  summary(rec) {
    const o = outcomeText(rec);
    return {title: o.title, body: `${o.body} Now open What if? and compare a late go-around, or nobody touching the controls, and try a stronger storm.`, why: TAKEAWAY};
  },
  variantNotes: {
    late: (rec, ended) => (ended ? {...outcomeText(rec), why: 'Compare the lowest point with the early go-around. The late decision also comes with a startle: about 2 seconds before anything happens.'}
      : {title: 'Press on, go around late', body: 'This pilot keeps flying the approach, chases the glidepath with the nose, and only goes around when it is obviously going wrong.'}),
    handsoff: (rec, ended) => (ended ? {...outcomeText(rec), trap: 'Nobody touching the controls is what happens when a pilot freezes, or is busy looking outside for the runway.'}
      : {title: 'Nobody touches the controls', body: 'The yoke and throttle stay exactly where they were on the stable approach. Watch what the air alone does to the airplane.'}),
  },
  quiz: [
    {q: 'On short final near a thunderstorm, the airspeed rises 10 kt with no change of power. What is the best response?', options: ['Go around now', 'Reduce power to hold 65 kt and continue', 'Lower the nose and continue', 'Add flaps'], answer: 0,
      why: 'An unexplained airspeed gain near a storm is the first stage of a microburst. Go around while you still have height and energy.'},
    {q: 'Why can a light airplane not simply climb out of a strong microburst downdraft?', options: ['The downdraft can be stronger than its best rate of climb', 'The engine loses power in rain', 'The flaps must come up first', 'It can, at full power'], answer: 0,
      why: 'Downdrafts can reach thousands of feet per minute. A C172 at full power climbs at a few hundred.'},
    {q: 'A 20 kt headwind turns into a 20 kt tailwind. How much airspeed do you lose?', options: ['About 40 kt', 'About 20 kt', 'None, groundspeed changes instead', 'About 10 kt'], answer: 0,
      why: 'The airspeed you gained in the headwind goes, and the tailwind takes as much again: 20 + 20 = 40 kt.'},
    {q: 'What is the best defence against a microburst?', options: ['Avoid it: hold or divert until the storm moves off', 'Fly the approach 10 kt faster', 'Use full flaps', 'Fly through the middle of the rain shaft'], answer: 0,
      why: 'Microbursts seldom last more than about 15 minutes. Waiting costs little.'},
  ],

  // ---- scene ----
  onRecording(api, rec) {
    const st = api.state, lam = STRENGTHS[rec.result.strength];
    if (!st.built) {
      st.built = true;
      const R = rng(1172), [cn, ce] = toWorld(MB.xc, 0);
      const holder = new THREE.Group(); holder.position.copy(api.W(cn, ce, 0)); holder.rotation.y = -R36L.hdgTrue * D2R;
      st.storm = makeStorm(R); st.air = makeAir(R);
      holder.add(st.storm.group, st.air.group); api.add(holder);
      const [an, ae] = toWorld(-4800), [bn, be] = toWorld(15.24 / TAN3);
      st.glide = api.dashed([api.W(an, ae, 15.24 + TAN3 * 4800 + 1), api.W(bn, be, 1)], 0xffffff, 30, 22, 0.55); api.add(st.glide);
      st.restore = stormMood(api.scene);
      st.rain = document.getElementById('rain');
    }
    st.storm.setStrength(lam); st.air.setStrength(lam);
  },
  onToggle(api, id, on) {
    const st = api.state;
    if (id === 'air' && st.air) st.air.group.visible = on;
    if (id === 'glide' && st.glide) st.glide.visible = on;
  },
  update(api, f, t, dt) {
    const st = api.state; if (!st.built) return;
    const pb = api.playback();
    st.storm.update(dt);
    if (st.air.group.visible) { st.air.update(dt * (pb.playing ? pb.speed : 1)); st.air.setArrows(api.view() !== 'cockpit'); }
    const {x} = toApproach(f.n, f.e), inShaft = Math.max(0, 1 - Math.abs(x - MB.xc) / (MB.R * 1.1));
    if (st.rain) st.rain.style.opacity = api.view() === 'cockpit' ? (inShaft * 0.9).toFixed(2) : '0';
    if (f.stall) api.say('STALL WARNING', 0.3, true);
  },
  dispose(api) {
    const st = api.state;
    st.restore?.();
    if (st.rain) st.rain.style.opacity = '0';
  },
};
