// Node check of the scripted flights: node tools/test_scenarios.mjs
import {takeoff, levelOff, turn, pattern} from '../js/sim/scenarios.js';
import {steadyState} from '../js/sim/flight.js';

const fmt = (r) => `t=${r.tEnd.toFixed(0)}s crashed=${r.crashed} markers=${r.markers.map((m) => `${m.label}@${m.t.toFixed(1)}`).join(', ')}`;
const t0 = Date.now();
for (const v of ['normal', 'early', 'late', 'norudder']) {
  const r = takeoff(v); const f = r.frames;
  const lo = r.markers.find((m) => m.id === 'liftoff');
  const fl = lo ? f[Math.round(lo.t * 30)] : null;
  const maxCross = Math.max(...f.filter((x) => x.ground).map((x) => Math.abs(x.e - (-163.6 + (x.n + 783.6) / 1524.6 * 27.8))));
  console.log(`takeoff ${v}: ${fmt(r)} liftoffDist=${fl ? (fl.n + 783.6).toFixed(0) : '-'}m maxCross=${maxCross.toFixed(1)}m stallFrames=${f.filter((x) => x.stall).length}`);
}
for (const v of ['lead', 'late']) {
  const r = levelOff(v); console.log(`levelOff ${v}: ${fmt(r)} maxAlt=${Math.max(...r.frames.map((x) => x.alt)).toFixed(0)}`);
}
for (const v of ['coordinated', 'nobackpressure', 'skid', 'slip']) {
  const r = turn(v); const f = r.frames;
  console.log(`turn ${v}: ${fmt(r)} minAlt=${Math.min(...f.map((x) => x.alt)).toFixed(0)} maxBall=${Math.max(...f.map((x) => Math.abs(x.ball))).toFixed(2)} maxG=${Math.max(...f.map((x) => x.g)).toFixed(2)}`);
}
for (const v of ['normal', 'high', 'low', 'fast', 'goaround', 'goaround-flapsup']) {
  const r = pattern(v); const f = r.frames, last = f[f.length - 1];
  const td = r.markers.find((m) => m.id === 'td');
  const tdf = td ? f[Math.round(td.t * 30)] : null;
  console.log(`pattern ${v}: ${fmt(r)} sink=${r.sink.toFixed(0)} tdAlong=${tdf ? (tdf.n + 783.6).toFixed(0) : '-'} minAglEnd=${Math.min(...f.slice(-600).map((x) => x.agl)).toFixed(0)}`);
}
console.log('steady 0deg 0.75 thr:', steadyState(0, 0.75)); console.log('steady 6deg full:', steadyState(6, 1.0));
console.log('done in', ((Date.now() - t0) / 1000).toFixed(1), 's');
