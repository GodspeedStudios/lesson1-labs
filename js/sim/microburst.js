// microburst.js: the Oseguera-Bowles analytic microburst (NASA, 1988), placed on the final approach to KDTO 36L.
// A downdraft shaft that spreads out near the ground: along the approach the aircraft meets a headwind, then the
// downdraft, then a tailwind. Ported from the Windshear Lab prototype. No three.js here, so Node can test it.
//
// Approach frame: x = metres along the approach (36L threshold at 0, negative = before it), h = metres above the
// ground, z = metres right of the extended centreline. World frame (flight model): NED, n/e from the KDTO reference.
import {RWY} from './kdto.js';

export const R36L = RWY['36L'];
// Centre 1.8 km before the threshold, shaft radius R, outflow depth zStar, surface layer eps (metres).
export const MB = {xc: -1800, R: 650, zStar: 300, eps: 40};
// Scaling factor lambda for each storm strength (1/s).
export const STRENGTHS = {moderate: 0.08, strong: 0.11, severe: 0.14, calm: 0};   // calm: for tests only
export const STRENGTH_LABELS = {moderate: 'Moderate', strong: 'Strong', severe: 'Severe'};

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Air velocity at (x, h, z) in the approach frame, m/s: [along (+ = towards the runway, a tailwind), up, right].
export function wind(x, h, z, lam) {
  const {xc, R, zStar, eps} = MB;
  const dx = x - xc, dz = z || 0, r = Math.max(Math.hypot(dx, dz), 1e-3), hh = Math.max(h, 0);
  const shape = Math.exp(-hh / zStar) - Math.exp(-hh / eps);               // outflow profile with height
  const radial = (lam * R * R / (2 * r)) * (1 - Math.exp(-((r / R) ** 2))) * shape;
  const w = -lam * Math.exp(-((r / R) ** 2)) * (eps * (Math.exp(-hh / eps) - 1) - zStar * (Math.exp(-hh / zStar) - 1));
  // Beyond about 3 radii the outflow has not arrived yet: fade to still air so the approach starts calm.
  const fade = 1 - smooth(2.0 * R, 3.0 * R, r);
  return [radial * fade * dx / r, w * fade, radial * fade * dz / r];
}

// World position (n, e) of a point in the approach frame, and back.
export const toWorld = (x, z = 0) => R36L.at(x, z);
export function toApproach(n, e) { const t = R36L.track(n, e); return {x: t.along, z: t.cross}; }

// Wind in NED (m/s) at a world position, for the flight model. upM = metres above the field datum.
export function windNED(n, e, upM, lam, groundAt) {
  const {x, z} = toApproach(n, e), h = upM - (groundAt ? groundAt(n, e) : 0);
  const [u, w, v] = wind(x, h, z, lam), d = R36L.dir, r = R36L.right;
  return [d[0] * u + r[0] * v, d[1] * u + r[1] * v, -w];
}
