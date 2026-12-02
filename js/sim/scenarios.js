// scenarios.js: scripted "pilots" fly each manoeuvre in the flight model (correctly, or with a common mistake)
// and the recorder turns the flight into a replay: frames every 1/30 s plus named markers for the timeline.
// Everything the student watches is real physics, not animation.
import {C172, DT, KT, FT, G} from './flight.js';
import {RWY, MAG_VAR, PATTERN_ALT, FIELD_FT, papiWhites} from './kdto.js';
import {MB, STRENGTHS, windNED} from './microburst.js';

const R2D = 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const w180 = (a) => ((a + 540) % 360) - 180;
const REC_DT = 1 / 30;

class Pilot {
  constructor(ac) { this.ac = ac; this.thetaCmd = 0; this.pitchI = 0; this.thrI = 0; }
  begin() { const o = this.ac.out(); this.thetaCmd = o.pitch; this.thrI = this.ac.c.throttle; }
  pitchTo(t, o, dt) {
    const q = this.ac.s.w[1] * R2D;
    this.pitchI = clamp(this.pitchI + (t - o.pitch) * 0.015 * dt, -0.7, 0.7);
    this.ac.c.pitch = clamp(0.07 * (t - o.pitch) - 0.035 * q + this.pitchI, -1, 1);
  }
  bankTo(t, o) { this.ac.c.roll = clamp(0.04 * (t - o.roll) - 0.012 * this.ac.s.w[0] * R2D, -1, 1); }
  hdgTo(t, max, o, dir = 0) {
    let e = w180(t - o.hdg);
    if (dir < 0 && e > 30) e -= 360;
    if (dir > 0 && e < -30) e += 360;
    this.bankTo(clamp(e * 1.5, -max, max), o);
  }
  speedPitch(v, o, dt) {
    // airspeed by pitch, with airspeed-trend damping so the phugoid doesn't build up
    const rate = this.prevIas === undefined ? 0 : (o.ias - this.prevIas) / dt;
    this.prevIas = o.ias;
    this.thetaCmd = clamp(this.thetaCmd + (o.ias - v) * 0.12 * dt, -6, 14);
    this.pitchTo(this.thetaCmd + clamp(0.6 * (o.ias - v) + 1.6 * rate, -6, 6), o, dt);
  }
  vsPitch(t, o, dt) {
    this.thetaCmd = clamp(this.thetaCmd + (t - o.vs) * 0.0015 * dt, -8, 14);
    this.pitchTo(this.thetaCmd + clamp((t - o.vs) * 0.004, -4, 4), o, dt);
  }
  altHold(a, o, dt) { this.vsPitch(clamp((a - o.alt) * 4, -700, 700), o, dt); }
  rpmTo(r, o, dt) { this.ac.c.throttle = clamp(this.ac.c.throttle + clamp((r - o.rpm) * 0.0008, -0.25, 0.25) * dt, 0, 1); }
  speedThrottle(v, o, dt) {
    this.thrI = clamp(this.thrI + (v - o.ias) * 0.01 * dt, 0, 1);
    this.ac.c.throttle = clamp(this.thrI + 0.04 * (v - o.ias), 0, 1);
  }
}

// Run a scripted flight. script(ctx) is called at 30 Hz and returns false to stop.
// preroll: seconds flown before the recording starts (ctx.t is negative then), so a replay can open on a settled state.
function fly(setup, script, maxT = 400, preroll = 0) {
  const ac = new C172(); const p = new Pilot(ac);
  setup(ac, p); p.begin();
  const frames = [], markers = [], once = new Set();
  const ctx = {ac, p, c: ac.c, t: 0, phase: 0, phaseT: 0, data: {},
    mark(id, label) { if (!once.has(id)) { once.add(id); markers.push({t: ctx.t, id, label}); } },
    go(ph) { ctx.phase = ph; ctx.phaseT = 0; p.begin(); }};
  let t = -preroll;
  while (t < maxT) {
    const o = ac.out();
    ctx.t = t; ctx.o = o;
    const tr = RWY['36L'].track(ac.s.pos[0], ac.s.pos[1]);
    ctx.along = tr.along; ctx.cross = tr.cross;
    if (script(ctx) === false || ac.o.crashed) break;
    if (t > -REC_DT / 2) { const fr = snapshot(ac, o, Math.max(0, t), ctx.data.note); if (ctx.data.rec) Object.assign(fr, ctx.data.rec); frames.push(fr); }
    for (let i = 0; i < Math.round(REC_DT / DT); i++) ac.step();
    t += REC_DT; ctx.phaseT += REC_DT;
  }
  return {frames, markers, tEnd: frames[frames.length - 1].t, crashed: ac.o.crashed, sink: ac.o.sinkAtTouch, data: ctx.data};
}

function snapshot(ac, o, t, note) {
  const s = ac.s, c = ac.c, f = ac.o.forces;
  return {t, n: s.pos[0], e: s.pos[1], up: -s.pos[2], q: s.att.slice(),
    ias: o.ias, gs: o.gs, alt: o.alt, agl: o.agl, vs: o.vs, pitch: o.pitch, roll: o.roll, hdg: o.hdg, turn: o.turn,
    ball: o.ball, g: o.g, alpha: o.alpha, beta: o.beta, stall: o.stall, rpm: o.rpm,
    thr: c.throttle, cp: c.pitch, cr: c.roll, cy: c.yaw, flaps: s.flaps, trim: c.trim,
    lift: f.lift, drag: f.drag, thrust: f.thrust, ground: ac.o.any, note};
}

// Interpolated frame at time t.
export function sampleAt(rec, t) {
  const fr = rec.frames, i = clamp(Math.floor(t / REC_DT), 0, fr.length - 2), a = fr[i], b = fr[i + 1];
  const k = clamp((t - a.t) / REC_DT, 0, 1), out = {};
  for (const key in a) {
    const va = a[key], vb = b[key];
    if (typeof va === 'number') {
      out[key] = key === 'hdg' ? (va + w180(vb - va) * k + 360) % 360 : va + (vb - va) * k;
    } else out[key] = k < 0.5 ? va : vb;
  }
  // quaternion slerp-lite (frames are close together)
  let qb = b.q; if (a.q[0] * qb[0] + a.q[1] * qb[1] + a.q[2] * qb[2] + a.q[3] * qb[3] < 0) qb = qb.map((x) => -x);
  const q = a.q.map((x, j) => x + (qb[j] - x) * k), l = Math.hypot(...q);
  out.q = q.map((x) => x / l);
  return out;
}

const R36L = RWY['36L'];
const TRUE36 = R36L.hdgTrue;      // ~1 deg true

// ---------------------------------------------------------------------------------------- takeoff and climb
export function takeoff(variant = 'normal') {
  const rotate = variant === 'early' ? 45 : variant === 'late' ? 65 : 55;
  return fly((ac) => { const [n, e] = R36L.at(15); ac.resetOnGround(n, e, TRUE36); if (variant === 'norudder') ac.autoRudder = false; },
    (x) => {
      const {o, c, p, t} = x, dt = REC_DT;
      if (t < 1.5) { c.brake = 1; c.throttle = 0; return true; }
      c.brake = 0; c.flaps = 0;
      c.throttle = Math.min(1, (t - 1.5) * 0.6);
      if (c.throttle >= 1) x.mark('power', 'Full power');
      if (o.ias > 15) x.mark('alive', 'Airspeed alive');
      if (variant === 'norudder') c.yaw = 0;
      else if (x.ac.o.any) c.yaw = clamp(-x.cross * 0.15 - w180(o.hdg - TRUE36) * 0.08, -1, 1);
      else c.yaw = 0;   // in the air: rudder to keep the ball centred (auto-rudder)
      if (x.phase === 0) {
        p.bankTo(0, o);
        if (o.ias >= rotate) { x.mark('rotate', `Rotate (${rotate} kt)`); x.go(1); }
        else c.pitch = 0;
      }
      if (x.phase === 1) {
        p.bankTo(0, o); p.pitchTo(9, o, dt);
        if (!x.ac.o.any) { x.data.air = (x.data.air || 0) + dt; if (x.data.air > 0.5) { x.mark('liftoff', 'Lift-off'); x.go(2); } } else x.data.air = 0;
        if (x.phaseT > 25) return false;
      }
      if (x.phase === 2) {
        if (variant === 'norudder') c.yaw = 0;
        if (o.ias < 68 || o.agl < 30) { p.pitchTo(8, o, dt); p.begin(); } else p.speedPitch(74, o, dt);
        p.hdgTo(TRUE36, 15, o);
        if (Math.abs(o.ias - 74) < 2) x.mark('vy', 'Climbing at Vy 74');
        if (o.alt > 1350) return false;
      }
      return t < 120;
    });
}

// ---------------------------------------------------------------------------------------- level-off
export function levelOff(variant = 'lead') {
  return fly((ac) => { ac.resetInAir(0, 3000, 2450, 0, 74, 0); ac.c.throttle = 1; },
    (x) => {
      const {o, c, p} = x, dt = REC_DT;
      p.hdgTo(0, 10, o);
      const start = variant === 'lead' ? 2930 : 3015;   // lead by ~10% of the climb rate, or notice late
      const ramp = variant === 'lead' ? 4 : 6;
      if (x.phase === 0) { c.throttle = 1; p.speedPitch(74, o, dt); if (o.alt >= start) { x.mark('start', 'Start the level-off'); x.go(1); } }
      if (x.phase === 1) {
        // lower the nose to the level attitude over ~3 s, then hold the altitude reached
        if (x.data.p0 === undefined) x.data.p0 = o.pitch;
        if (x.phaseT < ramp + 1) { p.pitchTo(x.data.p0 + (2.5 - x.data.p0) * Math.min(1, x.phaseT / ramp), o, dt); p.begin(); }
        else p.altHold(3000, o, dt);
        if (Math.abs(o.vs) < 100 && Math.abs(o.alt - 3000) < 40) x.mark('level', 'Level');
        if (o.ias > 100) { x.mark('power', 'Power back to 2,300 RPM'); x.data.cruise = true; }
        if (x.data.cruise) p.rpmTo(2300, o, dt); else c.throttle = 1;
        x.data.max = Math.max(x.data.max || 0, o.alt);
        if (x.data.cruise && x.phaseT > 30) { x.mark('trim', 'Trimmed and stable'); if (x.phaseT > 34) return false; }
      }
      return true;
    }, 120);
}

// ---------------------------------------------------------------------------------------- medium-bank turn
export function turn(variant = 'coordinated') {
  return fly((ac) => { ac.resetInAir(0, 3000, 3000, 0, 100, 0); ac.autoRudder = false; },
    (x) => {
      const {o, c, p, t} = x, dt = REC_DT;
      // "Step on the ball": rudder toward the ball (coordinated flight)
      x.data.bf = (x.data.bf || 0) + (o.ball - (x.data.bf || 0)) * dt / 0.6;          // smoothed ball
      x.data.yi = clamp((x.data.yi || 0) + x.data.bf * 0.35 * dt, -0.4, 0.4);
      const vb = x.ac.toBody(x.ac.s.vel), beta = Math.asin(clamp(vb[1] / Math.hypot(...vb), -1, 1));
      c.yaw = clamp(x.data.yi + 4 * beta + 0.22 * c.roll, -1, 1);
      if (x.phase === 0) { p.altHold(3000, o, dt); p.bankTo(0, o); p.rpmTo(2400, o, dt); if (t > 3) { x.mark('rollin', 'Roll in'); x.go(1); x.data.pitch0 = o.pitch; } }
      if (x.phase >= 1 && x.phase <= 2) {
        p.rpmTo(2400, o, dt);
        if (variant === 'nobackpressure') { if (x.data.cp0 === undefined) x.data.cp0 = c.pitch; c.pitch = x.data.cp0; }   // yoke held still
        else p.altHold(3000, o, dt);
        if (variant === 'skid') c.yaw = -0.45;
        if (variant === 'slip') c.yaw = 0.25;
      }
      if (x.phase === 1) {
        p.bankTo(-30, o);
        if (o.roll < -27) x.mark('est', 'Established at 30°');
        if (w180(o.hdg - 180) < 15 && w180(o.hdg - 180) > -40) { x.mark('rollout', 'Start the roll-out'); x.go(2); }
      }
      if (x.phase === 2) {
        p.bankTo(0, o);
        if (variant === 'skid' || variant === 'slip') c.yaw = 0;
        if (Math.abs(o.roll) < 3) { x.mark('level', 'Wings level'); x.data.done = (x.data.done || 0) + dt; if (x.data.done > 5) return false; }
      }
      return t < 120;
    }, 120);
}

// ---------------------------------------------------------------------------------------- pattern and landing
// variant: normal | high | low | fast | goaround | goaround-flapsup
export function pattern(variant = 'normal') {
  const path = 3.0;
  const aimShift = variant === 'high' ? 380 : variant === 'low' ? -260 : 0;   // metres: aim long (high) or short (low)
  const vfinal = variant === 'fast' ? 78 : 65;
  return fly((ac) => {
    const [n, e] = R36L.at(1700, -1300);
    ac.resetInAir(n, e, PATTERN_ALT, RWY['18R'].hdgTrue, 85, 0);
  }, (x) => {
    const {o, c, p} = x, dt = REC_DT, along = x.along, cross = x.cross;
    x.data.papi = papiWhites(R36L, x.ac.s.pos[0], x.ac.s.pos[1], -x.ac.s.pos[2] + 1.0);
    if (x.phase === 0) {   // downwind
      p.hdgTo(RWY['18R'].hdgTrue, 15, o);
      if (along > 0) { p.altHold(PATTERN_ALT, o, dt); p.speedThrottle(85, o, dt); c.flaps = 0; }
      else { x.mark('abeam', 'Abeam the numbers'); c.flaps = 10; p.speedThrottle(80, o, dt); p.vsPitch(-380, o, dt);
        if (-along >= Math.abs(cross) * 0.95) { x.mark('base', 'Turn base'); x.go(1); } }
    }
    if (x.phase === 1) {   // base
      c.flaps = 20; p.speedThrottle(70, o, dt); p.vsPitch(-380, o, dt);
      const turnIn = Math.abs(cross) < 330;
      p.hdgTo(turnIn ? TRUE36 : (TRUE36 + 90) % 360, 22, o, turnIn ? -1 : 0);
      if (Math.abs(w180(o.hdg - TRUE36)) < 35 || Math.abs(cross) < 150) { x.mark('final', 'Final'); x.go(2); }
    }
    if (x.phase === 2) {   // final
      c.flaps = 30;
      const dist = -along, hdes = 15.24 + Math.tan(path * Math.PI / 180) * Math.max(dist + aimShift, 0), h = o.agl / FT;
      const vsBase = -(o.gs / KT) * Math.tan(path * Math.PI / 180) * 196.85;
      p.vsPitch(vsBase + clamp((hdes - h) * 25, -400, 400), o, dt);
      p.speedThrottle(vfinal, o, dt);
      p.hdgTo(TRUE36 - clamp(cross * 0.25, -30, 30), 20, o);
      if (o.agl < 520) x.mark('500', '500 ft: stable?');
      if (variant.startsWith('goaround') && o.agl < 250) { x.mark('ga', 'Go around!'); x.go(10); return true; }
      if (o.agl < 40) { x.mark('flare', 'Over the threshold: flare'); x.go(3); }
    }
    if (x.phase === 3) {   // flare
      c.throttle = 0;
      if (!x.data.flareTheta) x.data.flareTheta = o.pitch;
      const prog = 1 - clamp(o.agl / 40, 0, 1), extra = o.vs < -250 ? clamp((-250 - o.vs) * 0.01, 0, 3) : 0;
      p.pitchTo(x.data.flareTheta + prog * 9.5 + extra, o, dt);
      p.hdgTo(TRUE36 - clamp(cross * 0.3, -8, 8), 5, o);
      if (x.ac.o.mains) { x.mark('td', 'Touchdown'); x.data.td = {along, sink: x.ac.o.sinkAtTouch, ias: o.ias}; x.go(4); }
    }
    if (x.phase === 4) {   // rollout
      c.throttle = 0; c.pitch = 0; c.roll = 0; c.brake = o.gs < 45 ? 1 : 0.4;
      c.yaw = clamp(-cross * 0.15 - w180(o.hdg - TRUE36) * 0.08, -1, 1);
      if (o.gs < 8) { x.mark('stop', 'Slowed to taxi speed'); return false; }
    }
    if (x.phase === 10) {  // go-around
      c.throttle = Math.min(1, c.throttle + dt * 2);
      if (c.throttle >= 1) x.mark('gapower', 'Full power');
      if (variant === 'goaround-flapsup') { if (x.phaseT > 1.2) { c.flaps = 0; x.mark('gaflaps0', 'Flaps up all at once'); } }
      else {
        if (x.phaseT > 1.2) { c.flaps = Math.min(c.flaps, 20); x.mark('gaflaps20', 'Flaps 20'); }
        if (o.vs > 200 && x.phaseT > 4) { x.mark('posrate', 'Positive rate'); if (x.phaseT > 6) { c.flaps = Math.min(c.flaps, 10); x.mark('gaflaps10', 'Flaps 10'); } }
        if (o.ias > 62 && o.agl > 350) { c.flaps = 0; x.mark('gaflaps0', 'Flaps up'); }
      }
      if (x.phaseT < 6) p.pitchTo(8, o, dt); else p.speedPitch(72, o, dt);
      p.hdgTo(TRUE36 - clamp(cross * 0.1, -10, 10), 10, o);
      x.data.minAgl = Math.min(x.data.minAgl ?? 1e9, o.agl);
      if (o.agl > 800 || x.phaseT > 60) return false;
    }
    x.data.note = x.data.papi;
    return true;
  }, 400);
}

// ---------------------------------------------------------------------------------------- microburst on final
// A stabilised 3 deg approach to 36L (65 kt, flaps 20) flies into a microburst centred 1.8 km short of the runway.
// variant = who is flying: 'early' goes around at the first sign (AC 00-54 style cues), 'late' presses on and goes
// around only when it is obviously going wrong, 'handsoff' leaves the controls where they were.
// opts.strength = 'moderate' | 'strong' | 'severe'; opts.ground = terrain height function (browser only).
export function microburst(variant = 'early', opts = {}) {
  const lam = STRENGTHS[opts.strength || 'strong'], ground = opts.ground || null;
  const TAN = Math.tan(3 * Math.PI / 180), PRE = 70, START = -4400 - PRE * 33, VREF = 65, FLAPS = 20, KT_FPM = 101.27;
  const pathH = (along) => 15.24 + TAN * Math.max(-along, 0);     // metres above the runway: 50 ft over the threshold
  const aWarn = (0.262 - 0.035 * FLAPS / 30) * R2D - 4.5;          // stall-warning angle of attack with flaps 20, deg
  const rec = fly((ac) => {
    const [n, e] = R36L.at(START);
    ac.wind = (n, e, up) => windNED(n, e, up, lam, ground);
    ac.groundAt = ground;
    ac.resetInAir(n, e, FIELD_FT + pathH(START) * FT, TRUE36, VREF, FLAPS);
  }, (x) => {
    const {o, c, p, t} = x, d = x.data, dt = REC_DT, along = x.along, cross = x.cross, ac = x.ac;
    const h = -ac.s.pos[2], err = pathH(along) - h;                // + = below the glidepath, metres
    const wn = ac.wind(ac.s.pos[0], ac.s.pos[1], h);
    const hw = -(wn[0] * R36L.dir[0] + wn[1] * R36L.dir[1]) * KT, down = wn[2] * 196.85;
    d.rec = {hw, down, below: err * FT};
    // what the pilot perceives: the instruments read through a human reaction lag
    d.vF = d.vF ?? o.ias; d.vsF = d.vsF ?? o.vs;
    d.vF += (o.ias - d.vF) / 1.5 * dt; d.vsF += (o.vs - d.vsF) / 1.5 * dt;
    // lesson stages, read off the air the aircraft actually meets
    d.st = d.st || 0;
    if (d.st === 0 && hw > 3) { d.st = 1; x.mark('headwind', '1 Headwind'); }
    if (d.st === 1 && down > 2 * 196.85) { d.st = 2; x.mark('downdraft', '2 Downdraft'); }
    if (d.st === 2 && hw < -5) { d.st = 3; x.mark('tailwind', '3 Tailwind'); }
    if (t >= 0) d.minAgl = Math.min(d.minAgl ?? 1e9, o.agl);
    if (o.stall) d.warnTime = (d.warnTime || 0) + dt;

    // the ground: short of the runway is an accident, on it is a landing
    if (ac.o.any) {
      if (along < -20 || along > R36L.length) { d.outcome = {type: 'crashed', along, sink: o.vs}; x.mark('impact', 'Hits the ground'); return false; }
      if (!d.outcome) { d.outcome = {type: 'landed', along, sink: o.vs}; d.tdT = t; x.mark('td', 'Touchdown'); }
    }
    if (d.outcome?.type === 'landed') { c.throttle = 0; c.brake = 0.5; c.pitch = 0; return t - d.tdT < 4 && t < 200; }

    const approach = () => {
      const vsBase = -o.gs * TAN * KT_FPM;
      p.vsPitch(vsBase + clamp(err * 25, -400, 400), o, dt);
      p.speedThrottle(VREF, o, dt); c.throttle = Math.min(c.throttle, 0.75);   // small power corrections only
    };
    p.hdgTo(TRUE36 - clamp(cross * 0.25, -30, 30), 15, o);
    c.flaps = FLAPS;

    if (x.phase === 0) {   // flying the approach
      approach();
      // average control positions on the settled approach: what a trimmed, hands-off airplane would hold
      const k = Math.min(1, dt / 4); d.cpAvg = d.cpAvg ?? c.pitch; d.thrAvg = d.thrAvg ?? c.throttle;
      d.cpAvg += (c.pitch - d.cpAvg) * k; d.thrAvg += (c.throttle - d.thrAvg) * k;
      if (t >= 0 && d.thr0 === undefined) d.thr0 = d.thrAvg;
      if (variant === 'handsoff' && t >= 0) { d.frozen = {pitch: d.cpAvg, thr: d.thrAvg}; x.go(5); return true; }
      let why = null;
      if (t > 0 && variant === 'early') {
        // cues in the spirit of FAA AC 00-54: big airspeed or sink-rate deviations, or an unusual power setting
        if (d.vF > VREF + 6) why = 'Airspeed rose 6 kt with no power change';
        else if (c.throttle < d.thr0 - 0.12) why = 'Had to pull the power well back to hold 65 kt';
        else if (d.vF < VREF - 8) why = 'Airspeed fell 8 kt';
        else if (d.vsF < -900) why = 'Sink rate passed 900 fpm';
        else if (err > 15) why = 'Dropped below the glidepath';
        else if (o.stall) why = 'Stall warning';
      } else if (t > 0 && variant === 'late') {
        if (o.agl < 150 && (err > 20 || d.vsF < -1000)) why = 'Well below the path under 150 ft';
        else if (o.stall) why = 'Stall warning';
        else if (o.agl < 100 && d.vF < VREF - 10) why = 'Slow and low under 100 ft';
      }
      if (why) { d.ga = {t, along, agl: o.agl, reason: why, react: variant === 'late' ? 2.0 : 1.0}; x.mark('ga', 'Go-around'); x.go(1); }
    } else if (x.phase === 1) {   // go-around, after the reaction time (a late decision comes with a startle)
      if (x.phaseT < d.ga.react) approach();
      else {
        c.throttle = Math.min(1, c.throttle + dt * 2);
        p.pitchTo(Math.min(10, o.pitch + (aWarn - 1 - o.alpha)), o, dt);   // climb attitude just below the stall warning
      }
      if (x.phaseT > 30 && along > MB.xc + 2 * MB.R) { d.outcome = {type: 'escaped', along}; return false; }
    } else if (x.phase === 5) {   // hands off: the controls stay where they were
      c.pitch = d.frozen.pitch; c.throttle = d.frozen.thr;
    }
    if (along > 2200) { d.outcome = d.outcome || {type: 'escaped', along}; return false; }
    return t < 170;
  }, 200, PRE);
  const d = rec.data, last = rec.frames[rec.frames.length - 1];
  if (!d.outcome) d.outcome = rec.crashed ? {type: 'crashed', along: R36L.track(last.n, last.e).along, sink: last.vs} : {type: 'escaped'};
  rec.result = {variant, strength: opts.strength || 'strong', outcome: d.outcome, ga: d.ga || null, minAgl: d.minAgl, warnTime: d.warnTime || 0};
  return rec;
}

export const SCENARIOS = {takeoff, levelOff, turn, pattern, microburst};
