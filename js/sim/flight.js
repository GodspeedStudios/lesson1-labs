// flight.js: C172 flight model, ported from the Unreal project (FlightModel.cpp) so the labs replay the same physics.
// 6-DOF rigid body with stability-derivative aerodynamics, fixed-pitch propeller, spring/damper gear.
// Frames: world NED (x north, y east, z down; metres; z = 0 at the 640 ft field datum). Body FRD.
// No three.js here, so it also runs in Node for testing.

export const KT = 1.943844, FT = 3.28084, G = 9.80665;
export const FIELD_ELEV_M = 640 * 0.3048;
const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const MASS = 1000, SW = 16.17, BW = 11.0, CBAR = 1.494, IXX = 1285, IYY = 1825, IZZ = 2667, DISK = 2.84;
const CL0 = 0.31, CLA = 5.143, CLQ = 3.9, CLDE = 0.43, ALPHA_STALL = 0.262;
const CD0 = 0.036, KIND = 0.0567, CDB = 0.17;
const CYB = -0.39, CYDR = 0.187;
const CLB = -0.0923, CLP = -0.484, CLR = 0.0798, CLDA = 0.229, CLDR = 0.0147;
const CM0 = 0.04, CMA = -0.89, CMQ = -12.4, CMAD = -5.2, CM_NU = 0.9, CM_FLAP = -0.02;
const CNB = 0.0587, CNP = -0.0278, CNR = -0.0937, CNDA = -0.0216, CNDR = 0.0645;
const ELEV_UP = 25 * D2R, ELEV_DN = 20 * D2R, TRIM_RANGE = 12 * D2R, AIL = 18 * D2R, RUD = 16 * D2R, STEER = 10 * D2R;
const K_NOSE = 30000, K_MAIN = 60000, B_NOSE = 2600, B_MAIN = 4800, MU_ROLL = 0.02, MU_BRAKE = 0.6, MU_SIDE = [0.7, 0.85, 0.85];
export const DT = 1 / 300;

// Gear and crash points in body FRD metres (from the Blender export, CG origin).
const WHEELS = [[1.2641, 0, 1.0445 + 0.070], [-0.3465, -1.2606, 1.05 + 0.064], [-0.3465, 1.2606, 1.05 + 0.064]];
const TAIL_LOW = [-4.818, 0, 0.2437];

// ---- small vector / quaternion helpers (q = [w, x, y, z]) --------------------------------------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
export function qmul(a, b) {
  return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
}
export const qaxis = (ax, ang) => { const s = Math.sin(ang / 2); return [Math.cos(ang / 2), ax[0] * s, ax[1] * s, ax[2] * s]; };
export function qrot(q, v) {   // rotate v by q (body -> NED)
  const [w, x, y, z] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
const qinv = (q) => [q[0], -q[1], -q[2], -q[3]];
const qnorm = (q) => { const l = Math.hypot(...q); return q.map((c) => c / l); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export const density = (altM) => 1.225 * Math.pow(Math.max(1 - 2.25577e-5 * altM, 0.1), 4.2559);
const flapCL = (f) => (f <= 20 ? 0.02 * f : 0.4 + 0.015 * (f - 20));
const flapCD = (f) => (f <= 10 ? 0.0006 * f : f <= 20 ? 0.006 + 0.0012 * (f - 10) : 0.018 + 0.002 * (f - 20));
export function thrustFor(V, rho, thr) {
  const sig = rho / 1.225, ts = (2100 - 2.5 * V) * sig, tp = 0.78 * 134000 * Math.pow(sig, 1.1) / Math.max(V, 8);
  return thr * Math.min(ts, tp) - 2.8 * V * (1 - thr);
}
export const targetRPM = (V, thr) => clamp(650 + 1700 * Math.pow(Math.max(thr, 0), 0.6) + V * KT * (1.2 + 1.8 * thr), 600, 2780);

export class C172 {
  constructor() {
    this.c = {pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, trim: 0, brake: 0};
    this.autoRudder = true;
    this.wind = null;       // optional (n, e, upM) -> wind velocity in NED m/s (microburst lessons)
    this.groundAt = null;   // optional (n, e) -> ground height above the field datum, m (default: flat)
    this.reset();
  }
  reset() {
    this.s = {pos: [0, 0, 0], vel: [0, 0, 0], att: [1, 0, 0, 0], w: [0, 0, 0], flaps: 0, rpm: 650, aPrev: 0, aDot: 0};
    this.o = {alpha: 0, beta: 0, stall: false, onGround: [false, false, false], mains: false, any: false,
      crashed: false, touchdown: false, sinkAtTouch: 0, forces: {lift: 0, drag: 0, thrust: 0, side: 0}, specY: 0, specZ: -G};
    this.prevMains = false;
  }
  toNED(v) { return qrot(this.s.att, v); }
  airVel() {   // velocity relative to the air mass (NED)
    const s = this.s; if (!this.wind) return s.vel;
    const w = this.wind(s.pos[0], s.pos[1], -s.pos[2]); return [s.vel[0] - w[0], s.vel[1] - w[1], s.vel[2] - w[2]];
  }
  gh(n, e) { return this.groundAt ? this.groundAt(n, e) : 0; }
  toBody(v) { return qrot(qinv(this.s.att), v); }

  aero(vb, rho, dt) {
    const s = this.s, c = this.c, o = this.o;
    const V = len(vb), thr = clamp(c.throttle, 0, 1), T = thrustFor(V, rho, thr);
    const F = [T, 0, 0], M = [-0.012 * Math.max(T, 0), 0, -0.05 * Math.max(T, 0) * clamp(1 - V / 60, 0.2, 1)];
    o.forces = {lift: 0, drag: 0, thrust: T, side: 0};
    if (V < 1) { s.aPrev = 0; s.aDot = 0; o.stall = false; return {F, M}; }
    const a = Math.atan2(vb[2], vb[0]), b = Math.asin(clamp(vb[1] / V, -1, 1));
    s.aDot += (clamp((a - s.aPrev) / dt, -3, 3) - s.aDot) * Math.min(1, dt / 0.05); s.aPrev = a;
    const qbar = 0.5 * rho * V * V, qc = qbar + 0.5 * Math.max(T, 0) / DISK, Vn = Math.max(V, 15);
    const ph = s.w[0] * BW / (2 * Vn), qh = s.w[1] * CBAR / (2 * Vn), rh = s.w[2] * BW / (2 * Vn), fr = s.flaps / 30;
    const p = clamp(c.pitch, -1, 1);
    const nu = clamp((p >= 0 ? p * ELEV_UP : p * ELEV_DN) + c.trim * TRIM_RANGE, -ELEV_DN, ELEV_UP);
    const da = clamp(c.roll, -1, 1) * AIL, dr = clamp(c.yaw, -1, 1) * RUD;
    const hw = Math.max(-s.pos[2] - this.gh(s.pos[0], s.pos[1]) + 0.95, 0.3), hb = 16 * hw / BW, ge = (hb * hb) / (1 + hb * hb);
    const aS = ALPHA_STALL - 0.035 * fr, aN = -0.2, clf = flapCL(s.flaps);
    let CL = CL0 + CLA * a + clf, st = 0;
    if (a > aS) {
      const clmax = CL0 + CLA * aS + clf; st = smooth((a - aS) / 0.12); CL = clmax * (1 - 0.3 * st);
      CL = CL + (1.15 * Math.sin(2 * a) - CL) * clamp((a - aS - 0.12) / 0.35, 0, 1);
    } else if (a < aN) {
      const clmin = CL0 + CLA * aN + clf; st = smooth((aN - a) / 0.12); CL = clmin * (1 - 0.3 * st);
      CL = CL + (1.15 * Math.sin(2 * a) - CL) * clamp((aN - a - 0.12) / 0.35, 0, 1);
    }
    CL += CLQ * qh - CLDE * nu * 0.3;
    CL *= 1 + 0.08 * (1 - ge);
    const CD = CD0 + flapCD(s.flaps) + KIND * ge * CL * CL + CDB * Math.abs(b) + 0.08 * st
      + 1.2 * Math.sin(Math.max(Math.abs(a) - 0.35, 0)) ** 2;
    const CY = CYB * b;
    const Cl = CLB * b + CLP * ph + CLR * rh + CLDA * da - CLDR * dr - 1.2 * st * b;
    const Cm = CM0 + CMA * a + CMQ * qh + CMAD * s.aDot * CBAR / (2 * Vn) + CM_FLAP * fr - 0.1 * st;
    const Cn = CNB * b + CNP * ph + CNR * rh + CNDA * da;
    const qs = qbar * SW, ca = Math.cos(a), sa = Math.sin(a);
    F[0] += qs * (-CD * ca + CL * sa); F[2] += qs * (-CD * sa - CL * ca); F[1] += qs * CY - qc * SW * CYDR * dr;
    M[0] += qs * BW * Cl; M[1] += qs * CBAR * Cm + qc * SW * CBAR * CM_NU * nu; M[2] += qs * BW * Cn + qc * SW * BW * CNDR * dr;
    o.alpha = a * R2D; o.beta = b * R2D; o.stall = a > aS - 4.5 * D2R;
    o.forces = {lift: qs * CL, drag: qs * CD, thrust: T, side: qs * CY};
    return {F, M};
  }

  step(dt = DT) {
    const s = this.s, c = this.c, o = this.o;
    const rho = density(FIELD_ELEV_M - s.pos[2]);
    const vb = this.toBody(this.airVel());
    if (this.autoRudder && Math.abs(c.yaw) < 0.05) {
      const V = len(vb);
      c.yaw = o.any ? clamp(-s.w[2] * 3 + 0.25 * clamp(c.throttle, 0, 1) * clamp(1 - V / 35, 0, 1), -1, 1)
        : clamp(7 * (V > 5 ? Math.asin(clamp(vb[1] / V, -1, 1)) : 0) + 0.22 * c.roll + 0.12 * c.throttle, -1, 1);
    }
    const {F: Fa, M: Ma} = this.aero(vb, rho, dt);
    let Fn = this.toNED(Fa), Mb = Ma.slice(), Fgb = [0, 0, 0];
    const wn = this.toNED(s.w);
    let mains = false, any = false;
    const fwd = this.toNED([1, 0, 0]); let fh = [fwd[0], fwd[1], 0]; const lf = Math.hypot(fh[0], fh[1]) || 1; fh = [fh[0] / lf, fh[1] / lf, 0];
    for (let i = 0; i < 3; i++) {
      const rn = this.toNED(WHEELS[i]), P = add(s.pos, rn), comp = P[2] + this.gh(P[0], P[1]);
      o.onGround[i] = comp > 0;
      if (comp <= 0) continue;
      any = true; if (i > 0) mains = true;
      if (comp > 0.3) { o.crashed = true; o.crashReason = 'gear collapsed'; }
      const vp = add(s.vel, cross(wn, rn));
      const fn = Math.max(0, (i === 0 ? K_NOSE : K_MAIN) * comp + (i === 0 ? B_NOSE : B_MAIN) * vp[2]);
      let wf = fh;
      if (i === 0) { const st = clamp(c.yaw, -1, 1) * STEER, cs = Math.cos(st), sn = Math.sin(st); wf = [fh[0] * cs - fh[1] * sn, fh[0] * sn + fh[1] * cs, 0]; }
      const wl = [-wf[1], wf[0], 0];
      const vl = dot(vp, wf), vt = dot(vp, wl);
      const brake = i > 0 ? clamp(c.brake, 0, 1) : 0;
      const fw = add(add([0, 0, -fn], mul(wf, -(MU_ROLL + MU_BRAKE * brake) * fn * Math.tanh(vl / 0.15))), mul(wl, -MU_SIDE[i] * fn * Math.tanh(vt / 0.25)));
      Fn = add(Fn, fw); const fwb = this.toBody(fw); Fgb = add(Fgb, fwb); Mb = add(Mb, cross(WHEELS[i], fwb));
    }
    { const rn = this.toNED(TAIL_LOW), P = add(s.pos, rn), comp = P[2] + this.gh(P[0], P[1]);
      if (comp > 0) {
        const vp = add(s.vel, cross(wn, rn)), fn = Math.max(0, 40000 * comp + 3000 * vp[2]);
        const h = Math.hypot(vp[0], vp[1]) || 1, fw = [-vp[0] / h * 0.4 * fn, -vp[1] / h * 0.4 * fn, -fn];
        Fn = add(Fn, fw); const fwb = this.toBody(fw); Fgb = add(Fgb, fwb); Mb = add(Mb, cross(TAIL_LOW, fwb));
      } }
    o.touchdown = false;
    if (mains && !this.prevMains) { o.sinkAtTouch = s.vel[2] * 196.85; o.touchdown = true; if (o.sinkAtTouch > 1000) { o.crashed = true; o.crashReason = 'hard landing'; } }
    this.prevMains = mains; o.mains = mains; o.any = any;
    const spec = mul(add(Fa, Fgb), 1 / MASS); o.specY = spec[1]; o.specZ = spec[2];
    Fn[2] += MASS * G;
    s.vel = add(s.vel, mul(Fn, dt / MASS)); s.pos = add(s.pos, mul(s.vel, dt));
    const w = s.w, Iw = [IXX * w[0], IYY * w[1], IZZ * w[2]], gy = cross(w, Iw);
    s.w = add(w, [(Mb[0] - gy[0]) / IXX * dt, (Mb[1] - gy[1]) / IYY * dt, (Mb[2] - gy[2]) / IZZ * dt]);
    if (any && len(s.vel) < 0.05 && c.throttle < 0.05 && c.brake > 0.5) { s.vel = [0, 0, s.vel[2]]; s.w = mul(s.w, 0.9); }
    const wm = len(s.w);
    if (wm > 1e-9) s.att = qnorm(qmul(s.att, qaxis(mul(s.w, 1 / wm), wm * dt)));
    s.flaps += clamp(c.flaps - s.flaps, -4 * dt, 4 * dt);
    s.rpm += (targetRPM(len(vb), clamp(c.throttle, 0, 1)) - s.rpm) * Math.min(1, dt / 0.6);
  }

  // Derived values for instruments, overlays and the autopilot.
  out() {
    const s = this.s, o = this.o, rho = density(FIELD_ELEV_M - s.pos[2]), vb = this.toBody(this.airVel());
    const xb = this.toNED([1, 0, 0]), yb = this.toNED([0, 1, 0]), zb = this.toNED([0, 0, 1]);
    const theta = Math.asin(clamp(-xb[2], -1, 1)), phi = Math.atan2(yb[2], zb[2]), psi = Math.atan2(xb[1], xb[0]);
    let minWheel = 1e9;
    for (const wpos of WHEELS) { const P = add(s.pos, this.toNED(wpos)); minWheel = Math.min(minWheel, -P[2] - this.gh(P[0], P[1])); }
    return {
      ias: Math.max(0, Math.sqrt(rho / 1.225) * vb[0] * KT), gs: Math.hypot(s.vel[0], s.vel[1]) * KT,
      alt: (FIELD_ELEV_M - s.pos[2]) * FT, agl: Math.max(0, minWheel) * FT, vs: -s.vel[2] * 196.85,
      pitch: theta * R2D, roll: phi * R2D, hdg: ((psi * R2D) % 360 + 360) % 360,
      turn: ((s.w[1] * Math.sin(phi) + s.w[2] * Math.cos(phi)) / Math.max(Math.cos(theta), 0.05)) * R2D,
      ball: clamp(-o.specY / (0.12 * G), -1, 1), g: -o.specZ / G, alpha: o.alpha, beta: o.beta,
      stall: o.stall && !(o.any && vb[0] * KT < 40), rpm: s.rpm,
    };
  }

  resetOnGround(n, e, hdgDeg) {
    this.reset();
    const pitch = -Math.atan2(WHEELS[1][2] - WHEELS[0][2], WHEELS[0][0] - WHEELS[1][0]);
    this.s.att = qmul(qaxis([0, 0, 1], hdgDeg * D2R), qaxis([0, 1, 0], pitch));
    this.s.pos = [n, e, -this.toNED(WHEELS[1])[2] + 0.002];
    this.c = {pitch: 0, roll: 0, yaw: 0, throttle: 0, flaps: 0, trim: 0, brake: 1};
    this.prevMains = true;
    for (let i = 0; i < 900; i++) this.step();
    this.s.vel = [0, 0, 0]; this.s.w = [0, 0, 0]; this.o.crashed = false;
  }

  solveTrim(V, rho, flaps) {
    const W = MASS * G, qbar = 0.5 * rho * V * V;
    let thr = 0.5, a = 0;
    for (let i = 0; i < 30; i++) {
      const T = thrustFor(V, rho, thr), cl = (W - T * Math.sin(a)) / (qbar * SW);
      a = (cl - CL0 - flapCL(flaps)) / CLA;
      const D = qbar * SW * (CD0 + flapCD(flaps) + KIND * cl * cl), sig = rho / 1.225;
      const tmax = Math.min((2100 - 2.5 * V) * sig, 0.78 * 134000 * Math.pow(sig, 1.1) / Math.max(V, 8));
      thr = clamp((D / Math.cos(a) + 2.8 * V) / (tmax + 2.8 * V), 0, 1);
    }
    const T = thrustFor(V, rho, thr), qc = qbar + 0.5 * Math.max(T, 0) / DISK;
    return {alpha: a, elev: -(qbar * (CM0 + CMA * a + CM_FLAP * flaps / 30)) / (qc * CM_NU), thr};
  }

  resetInAir(n, e, altFt, hdgDeg, iasKt, flaps) {
    this.reset();
    const altM = altFt / FT, rho = density(altM), V = iasKt / KT / Math.sqrt(rho / 1.225);
    const t = this.solveTrim(V, rho, flaps);
    this.s.att = qmul(qaxis([0, 0, 1], hdgDeg * D2R), qaxis([0, 1, 0], t.alpha));
    this.s.vel = this.toNED([V * Math.cos(t.alpha), 0, V * Math.sin(t.alpha)]);
    this.s.pos = [n, e, -(altM - FIELD_ELEV_M)]; this.s.flaps = flaps; this.s.aPrev = t.alpha;
    this.c = {pitch: 0, roll: 0, yaw: 0, throttle: t.thr, flaps, trim: clamp(t.elev / TRIM_RANGE, -1, 1), brake: 0};
    this.s.rpm = targetRPM(V, t.thr);
  }
}

// Steady flight for a given pitch attitude and power (used by the pitch + power explorer).
// Returns indicated airspeed and vertical speed once things settle, found by flying the model hands-off.
export function steadyState(pitchDeg, throttle, flaps = 0, altFt = 3000) {
  const ac = new C172();
  ac.resetInAir(0, 0, altFt, 0, 95, flaps);
  ac.c.throttle = throttle;
  let integ = 0;
  for (let i = 0; i < 300 * 90; i++) {            // 90 s of simulated flight with a pitch-attitude hold
    const o = i % 30 === 0 ? ac.out() : null;
    if (o) {
      const e = pitchDeg - o.pitch;
      integ = clamp(integ + e * 0.0015, -0.8, 0.8);
      ac.c.pitch = clamp(0.08 * e - 0.04 * ac.s.w[1] * R2D + integ, -1, 1);
      ac.c.roll = clamp(-0.04 * o.roll - 0.01 * ac.s.w[0] * R2D, -1, 1);
    }
    ac.step();
  }
  const o = ac.out();
  return {ias: o.ias, vs: o.vs, alpha: o.alpha, stall: o.stall, rpm: o.rpm};
}
