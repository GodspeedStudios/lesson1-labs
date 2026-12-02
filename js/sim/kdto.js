// kdto.js: KDTO (Denton Enterprise) reference data from FAA (AirNav, effective 26 Nov 2026).
// Local metres from the airport reference point: n = north, e = east. Field datum 640 ft MSL.
export const MAG_VAR = 4;            // 4 deg E: magnetic = true - 4
export const PATTERN_ALT = 1443;     // ft MSL
export const FIELD_FT = 640;

function runway(name, thr, far, width, displaced) {
  const dn = far[0] - thr[0], de = far[1] - thr[1], L = Math.hypot(dn, de);
  const dir = [dn / L, de / L], right = [-dir[1], dir[0]];
  const hdg = ((Math.atan2(dir[1], dir[0]) * 180) / Math.PI + 360) % 360;
  return {
    name, thr, far, width, displaced, dir, right, length: L, hdgTrue: hdg, hdgMag: (hdg - MAG_VAR + 360) % 360,
    // along-track from the landing threshold and cross-track (+ right of centreline)
    track(n, e) {
      const rn = n - (thr[0] + dir[0] * displaced), re = e - (thr[1] + dir[1] * displaced);
      return {along: rn * dir[0] + re * dir[1], cross: rn * right[0] + re * right[1]};
    },
    at(along, cross = 0) {   // n, e at a point relative to the landing threshold
      const a = along + displaced;
      return [thr[0] + dir[0] * a + right[0] * cross, thr[1] + dir[1] * a + right[1] * cross];
    },
  };
}

export const RWY = {
  '36R': runway('36R', [-1051.7, 87.2], [1082.1, 126.8], 45.72, 30.48),
  '18L': runway('18L', [1082.1, 126.8], [-1051.7, 87.2], 45.72, 0),
  '36L': runway('36L', [-783.6, -163.6], [741.0, -135.8], 22.86, 0),
  '18R': runway('18R', [741.0, -135.8], [-783.6, -163.6], 22.86, 0),
};

// 4-light PAPI on the left, 3.00 deg, ~300 m past the threshold. Inboard unit has the highest setting.
export const PAPI_ANGLES = [3.5, 3.17, 2.83, 2.5];
export function papiUnits(rwy) {
  return PAPI_ANGLES.map((ang, i) => {
    const [n, e] = rwy.at(300, -(rwy.width / 2 + 15 + i * 9));
    return {n, e, ang};
  });
}
export function papiWhites(rwy, n, e, upM) {
  let w = 0;
  for (const u of papiUnits(rwy)) {
    const d = Math.hypot(n - u.n, e - u.e);
    if ((Math.atan2(upM - 0.5, d) * 180) / Math.PI > u.ang) w++;
  }
  return w;
}
