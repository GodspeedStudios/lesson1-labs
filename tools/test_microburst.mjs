// Node check of the microburst lesson: node tools/test_microburst.mjs
import {microburst} from '../js/sim/scenarios.js';

const t0 = Date.now();
for (const s of ['moderate', 'strong', 'severe']) for (const v of ['early', 'late', 'handsoff']) {
  const r = microburst(v, {strength: s}), R = r.result, f = r.frames;
  const hw = f.map((x) => x.hw), ias = f.map((x) => x.ias), down = Math.max(...f.map((x) => x.down));
  const o = R.outcome;
  console.log([
    s.padEnd(8), v.padEnd(8), o.type.padEnd(8), `t=${r.tEnd.toFixed(0)}`, `minAgl=${R.minAgl?.toFixed(0)}`,
    `ga=${R.ga ? `${R.ga.reason} @${R.ga.agl.toFixed(0)}ft` : '-'}`, `stallWarn=${R.warnTime.toFixed(1)}s`,
    `ias ${Math.min(...ias).toFixed(0)}-${Math.max(...ias).toFixed(0)}`, `hw ${Math.min(...hw).toFixed(0)}..${Math.max(...hw).toFixed(0)}`,
    `down ${down.toFixed(0)}fpm`, o.type === 'crashed' ? `impact ${(-o.along * 3.28).toFixed(0)}ft short @${o.sink.toFixed(0)}fpm` : '',
    `markers=${r.markers.map((m) => `${m.id}@${m.t.toFixed(0)}`).join(',')}`,
  ].join(' '));
}
console.log('done in', ((Date.now() - t0) / 1000).toFixed(1), 's');
