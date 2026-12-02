// panel.js: C172 six-pack drawn on a 2D canvas (ported from the Unreal PanelInstruments).
// f: {ias, pitch, roll, alt, turn, ball, hdg (true), vs}. Also exports a single-gauge drawer for close-ups.
const GOLD = '#FFB600', WHITE = '#eeeeee', DIAL = '#0d0d10', BEZEL = '#050506';
const SKY = '#2b76c8', GROUND = '#6f4520';
const MAG_VAR = 4;

function polar(cx, cy, r, deg) { const a = deg * Math.PI / 180; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r]; }
function tick(g, cx, cy, r0, r1, deg, w, col = WHITE) {
  const [x0, y0] = polar(cx, cy, r0, deg), [x1, y1] = polar(cx, cy, r1, deg);
  g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
}
function arc(g, cx, cy, r, w, a0, a1, col) {
  g.strokeStyle = col; g.lineWidth = w; g.beginPath();
  g.arc(cx, cy, r, (a0 - 90) * Math.PI / 180, (a1 - 90) * Math.PI / 180); g.stroke();
}
function text(g, s, x, y, size, col = WHITE, bold = true) {
  g.fillStyle = col; g.font = `${bold ? 700 : 500} ${size}px 'Instrument Sans', system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
}
function needle(g, cx, cy, deg, len, w, tail = 0, col = WHITE) {
  g.save(); g.translate(cx, cy); g.rotate(deg * Math.PI / 180); g.fillStyle = col;
  g.beginPath(); g.moveTo(-w / 2, tail); g.lineTo(-w / 2, -len * 0.82); g.lineTo(0, -len); g.lineTo(w / 2, -len * 0.82); g.lineTo(w / 2, tail); g.closePath(); g.fill();
  g.restore();
}
function caseRing(g, cx, cy, r) {
  g.fillStyle = BEZEL; g.beginPath(); g.arc(cx, cy, r * 1.12, 0, Math.PI * 2); g.fill();
  g.fillStyle = DIAL; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
}
function hub(g, cx, cy, r) { g.fillStyle = '#2a2a2a'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }

const asiAng = (kt) => (kt <= 40 ? Math.max(kt, 0) / 40 * 25 : 25 + (Math.min(kt, 200) - 40) / 160 * 305);
export function drawASI(g, cx, cy, r, ias) {
  caseRing(g, cx, cy, r);
  arc(g, cx, cy, r * 0.82, r * 0.08, asiAng(40), asiAng(85), WHITE);
  arc(g, cx, cy, r * 0.905, r * 0.09, asiAng(48), asiAng(129), '#12a13a');
  arc(g, cx, cy, r * 0.905, r * 0.09, asiAng(129), asiAng(163), '#f2c40c');
  tick(g, cx, cy, r * 0.8, r * 0.97, asiAng(163), 5, '#d81a10');
  for (let k = 40; k <= 200; k += 5) tick(g, cx, cy, k % 20 ? r * 0.78 : r * 0.72, r * 0.95, asiAng(k), k % 20 ? 2 : 4);
  for (let k = 40; k <= 200; k += 20) { const [x, y] = polar(cx, cy, r * 0.55, asiAng(k)); text(g, String(k), x, y, r * 0.15); }
  text(g, 'AIRSPEED', cx, cy - r * 0.22, r * 0.09, WHITE, false); text(g, 'KNOTS', cx, cy + r * 0.3, r * 0.09, WHITE, false);
  needle(g, cx, cy, asiAng(ias), r * 0.9, r * 0.07, r * 0.18); hub(g, cx, cy, r * 0.08);
}
export function drawAI(g, cx, cy, r, pitch, roll) {
  caseRing(g, cx, cy, r);
  g.save(); g.beginPath(); g.arc(cx, cy, r * 0.97, 0, Math.PI * 2); g.clip();
  g.translate(cx, cy); g.rotate(-roll * Math.PI / 180);
  const ppd = r * 0.034, off = Math.max(-60, Math.min(60, pitch)) * ppd;
  g.fillStyle = SKY; g.fillRect(-r * 2, -r * 2 + off, r * 4, r * 2);
  g.fillStyle = GROUND; g.fillRect(-r * 2, off, r * 4, r * 2);
  g.strokeStyle = WHITE; g.lineWidth = 3; g.beginPath(); g.moveTo(-r * 2, off); g.lineTo(r * 2, off); g.stroke();
  g.lineWidth = 2.5;
  for (let k = -20; k <= 20; k += 5) { if (!k) continue; const y = off - k * ppd, h = k % 10 ? r * 0.13 : r * 0.26;
    if (Math.abs(y) < r * 0.75) { g.beginPath(); g.moveTo(-h, y); g.lineTo(h, y); g.stroke(); } }
  // bank pointer on the ball
  g.fillStyle = GOLD; g.beginPath(); const [tx, ty] = polar(0, 0, r * 0.84, 0); const [lx, ly] = polar(0, 0, r * 0.72, -5); const [rx, ry] = polar(0, 0, r * 0.72, 5);
  g.moveTo(tx, ty); g.lineTo(lx, ly); g.lineTo(rx, ry); g.fill();
  g.restore();
  for (const a of [-60, -30, -20, -10, 10, 20, 30, 60]) tick(g, cx, cy, r * 0.86, Math.abs(a) >= 30 ? r * 1.02 : r * 0.97, a, Math.abs(a) >= 30 ? 4 : 3);
  g.fillStyle = WHITE; g.beginPath(); const [a1, b1] = polar(cx, cy, r * 0.86, 0), [a2, b2] = polar(cx, cy, r, -5), [a3, b3] = polar(cx, cy, r, 5);
  g.moveTo(a1, b1); g.lineTo(a2, b2); g.lineTo(a3, b3); g.fill();
  g.fillStyle = GOLD; g.fillRect(cx - r * 0.52, cy - 3, r * 0.32, 6); g.fillRect(cx + r * 0.2, cy - 3, r * 0.32, 6);
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - r * 0.18, cy + r * 0.12); g.lineTo(cx + r * 0.18, cy + r * 0.12); g.closePath(); g.fill();
  g.beginPath(); g.arc(cx, cy, r * 0.035, 0, Math.PI * 2); g.fill();
}
export function drawALT(g, cx, cy, r, alt) {
  caseRing(g, cx, cy, r);
  for (let i = 0; i < 50; i++) tick(g, cx, cy, i % 5 ? r * 0.85 : r * 0.76, r * 0.95, i * 7.2, i % 5 ? 2 : 4);
  g.fillStyle = '#020202'; g.fillRect(cx + r * 0.28, cy - r * 0.1, r * 0.42, r * 0.2);
  for (let i = 0; i < 10; i++) { const [x, y] = polar(cx, cy, r * 0.6, i * 36); text(g, String(i), x, y, r * 0.17); }
  text(g, '29.92', cx + r * 0.49, cy, r * 0.1, WHITE, false); text(g, 'ALT', cx, cy - r * 0.3, r * 0.1, WHITE, false);
  const a = Math.max(alt, 0);
  needle(g, cx, cy, (a % 100000) / 100000 * 360, r * 0.96, r * 0.025);
  needle(g, cx, cy, (a % 10000) / 10000 * 360, r * 0.55, r * 0.11, r * 0.12);
  needle(g, cx, cy, (a % 1000) / 1000 * 360, r * 0.88, r * 0.06, r * 0.18); hub(g, cx, cy, r * 0.07);
}
export function drawTC(g, cx, cy, r, turn, ball) {
  caseRing(g, cx, cy, r);
  for (const a of [-90, -70, 70, 90]) tick(g, cx, cy, r * 0.7, r * 0.9, a, 5);
  const ty = cy + r * 0.48, tw = r * 0.6;
  g.fillStyle = '#c4c4bd'; g.fillRect(cx - tw, ty - r * 0.09, tw * 2, r * 0.18);
  g.fillStyle = BEZEL; g.fillRect(cx - r * 0.12, ty - r * 0.1, 3, r * 0.2); g.fillRect(cx + r * 0.12, ty - r * 0.1, 3, r * 0.2);
  g.fillStyle = '#060606'; g.beginPath(); g.arc(cx + Math.max(-1, Math.min(1, ball)) * (tw - r * 0.09), ty, r * 0.085, 0, Math.PI * 2); g.fill();
  const [lx, ly] = polar(cx, cy, r * 0.7, -110), [rx, ry] = polar(cx, cy, r * 0.7, 110);
  text(g, 'L', lx, ly, r * 0.14); text(g, 'R', rx, ry, r * 0.14);
  text(g, 'TURN COORDINATOR', cx, cy - r * 0.55, r * 0.075, WHITE, false); text(g, '2 MIN', cx, cy + r * 0.25, r * 0.08, WHITE, false);
  g.save(); g.translate(cx, cy); g.rotate(Math.max(-40, Math.min(40, turn / 3 * 20)) * Math.PI / 180);
  g.fillStyle = WHITE; g.fillRect(-r * 0.78, -r * 0.03, r * 1.56, r * 0.06); g.fillRect(-r * 0.03, -r * 0.16, r * 0.06, r * 0.16);
  g.beginPath(); g.arc(0, 0, r * 0.09, 0, Math.PI * 2); g.fill(); g.restore();
}
export function drawHI(g, cx, cy, r, hdgTrue) {
  caseRing(g, cx, cy, r);
  const hdg = ((hdgTrue - MAG_VAR) % 360 + 360) % 360;
  for (let i = 0; i < 72; i++) tick(g, cx, cy, i % 2 ? r * 0.86 : r * 0.8, r * 0.95, i * 5 - hdg, i % 2 ? 2 : 3);
  const L = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
  L.forEach((s, i) => { const [x, y] = polar(cx, cy, r * 0.64, i * 30 - hdg); text(g, s, x, y, r * (i % 3 ? 0.14 : 0.17), i % 3 ? WHITE : GOLD); });
  g.fillStyle = GOLD; g.beginPath(); const [a1, b1] = polar(cx, cy, r * 0.97, 0), [a2, b2] = polar(cx, cy, r * 1.06, -4), [a3, b3] = polar(cx, cy, r * 1.06, 4);
  g.moveTo(a1, b1); g.lineTo(a2, b2); g.lineTo(a3, b3); g.fill();
  g.fillStyle = WHITE; g.fillRect(cx - 2, cy - r * 0.4, 4, r * 0.7); g.fillRect(cx - r * 0.28, cy - r * 0.1, r * 0.56, 5); g.fillRect(cx - r * 0.12, cy + r * 0.24, r * 0.24, 4);
  text(g, String(Math.round(hdg) % 360).padStart(3, '0'), cx, cy + r * 0.48, r * 0.12, GOLD);
}
const vsiAng = (v) => 270 + Math.max(-1, Math.min(1, v / 2000)) * 168;
export function drawVSI(g, cx, cy, r, vs) {
  caseRing(g, cx, cy, r);
  for (let v = -2000; v <= 2000; v += 100) tick(g, cx, cy, v % 500 ? r * 0.85 : r * 0.76, r * 0.95, vsiAng(v), v % 500 ? 2 : 4);
  for (const v of [500, 1000, 1500, 2000]) {
    const s = v % 1000 ? (v / 1000).toFixed(1).replace('0.', '.') : String(v / 1000);
    for (const sg of [1, -1]) { const [x, y] = polar(cx, cy, r * 0.58, vsiAng(v * sg)); text(g, s, x, y, r * 0.14); }
  }
  const [zx, zy] = polar(cx, cy, r * 0.58, 270); text(g, '0', zx, zy, r * 0.14);
  text(g, 'UP', cx - r * 0.18, cy - r * 0.3, r * 0.09, WHITE, false); text(g, 'DOWN', cx - r * 0.18, cy + r * 0.3, r * 0.09, WHITE, false);
  text(g, 'VERTICAL SPEED', cx + r * 0.12, cy - r * 0.08, r * 0.07, WHITE, false);
  needle(g, cx, cy, vsiAng(vs), r * 0.9, r * 0.07, r * 0.18); hub(g, cx, cy, r * 0.08);
}

export function drawSixPack(g, W, H, f) {
  g.fillStyle = '#0e0f11'; g.fillRect(0, 0, W, H);
  const cw = W / 3, ch = H / 2, r = Math.min(cw, ch) * 0.42;
  const c = (i, j) => [cw * (i + 0.5), ch * (j + 0.5)];
  drawASI(g, ...c(0, 0), r, f.ias); drawAI(g, ...c(1, 0), r, f.pitch, f.roll); drawALT(g, ...c(2, 0), r, f.alt);
  drawTC(g, ...c(0, 1), r, f.turn, f.ball); drawHI(g, ...c(1, 1), r, f.hdg); drawVSI(g, ...c(2, 1), r, f.vs);
}
