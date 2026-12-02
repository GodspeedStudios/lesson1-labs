// overlays.js: teaching overlays. Thick arrows, text labels, flight-path trails, lines.
import * as THREE from 'three';

export const COLORS = {lift: 0x4fc3ff, weight: 0xff6b5a, thrust: 0x3fc77a, drag: 0xffb600, gold: 0xffb600, white: 0xffffff, navy: 0x051c2c};

export function makeArrow(color, radius = 0.08) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({color, depthTest: false, transparent: true, opacity: 0.95, fog: false});
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 12).translate(0, 0.5, 0), mat);
  const head = new THREE.Mesh(new THREE.ConeGeometry(radius * 2.6, 1, 16).translate(0, 0.5, 0), mat);
  g.add(shaft, head); g.renderOrder = 20; shaft.renderOrder = 20; head.renderOrder = 20;
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  g.set = (origin, dir, length) => {
    const L = Math.max(length, 0.001), hl = Math.min(L * 0.3, radius * 7);
    g.position.copy(origin); q.setFromUnitVectors(up, dir.clone().normalize()); g.quaternion.copy(q);
    shaft.scale.set(1, Math.max(L - hl, 0.001), 1); head.position.y = L - hl; head.scale.set(1, hl, 1);
    g.visible = length > 0.01;
  };
  g.material = mat;
  return g;
}

export function makeLabel(text, {color = '#ffffff', bg = 'rgba(5,28,44,0.85)', size = 0.05, border = '#FFB600'} = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({map: tex, depthTest: false, transparent: true, sizeAttenuation: false, fog: false});
  const s = new THREE.Sprite(mat); s.renderOrder = 30;
  s.setText = (t) => {
    if (t === s.userData.text) return; s.userData.text = t;
    const font = "600 44px 'Instrument Sans', system-ui, sans-serif";
    g.font = font; const w = Math.ceil(g.measureText(t).width) + 44;
    if (c.width !== w && s.userData.sized) tex.dispose();   // size change: let three re-allocate the GPU texture
    c.width = w; c.height = 72; g.font = font; s.userData.sized = true;
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, 72, 16); g.fill();
    if (border) { g.fillStyle = border; g.fillRect(0, 66, w, 6); }
    g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(t, 22, 36);
    tex.needsUpdate = true; s.scale.set(size * w / 72, size, 1);
  };
  s.setText(text);
  return s;
}

export function makeTrail(points, color = 0xffb600, opacity = 0.9) {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({color, transparent: true, opacity, depthTest: true, fog: false}));
  line.frustumCulled = false;
  line.setProgress = (k) => geo.setDrawRange(0, Math.max(2, Math.floor(points.length * k)));
  return line;
}

export function makeDashed(points, color = 0xffffff, dash = 30, gap = 18, opacity = 0.8) {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(geo, new THREE.LineDashedMaterial({color, dashSize: dash, gapSize: gap, transparent: true, opacity, fog: false}));
  line.computeLineDistances(); line.frustumCulled = false;
  return line;
}

// Axis triad through the aircraft (for Lab 1).
export function makeAxes() {
  const g = new THREE.Group();
  const defs = [
    {dir: new THREE.Vector3(1, 0, 0), color: 0x3fc77a, label: 'Longitudinal axis: roll', len: 6.5},
    {dir: new THREE.Vector3(0, 0, 1), color: 0x4fc3ff, label: 'Lateral axis: pitch', len: 7},
    {dir: new THREE.Vector3(0, 1, 0), color: 0xff6b5a, label: 'Vertical axis: yaw', len: 3.6},
  ];
  for (const d of defs) {
    const a = makeArrow(d.color, 0.05); a.set(d.dir.clone().multiplyScalar(-d.len), d.dir, d.len * 2); g.add(a);
    const l = makeLabel(d.label, {size: 0.028}); l.position.copy(d.dir.clone().multiplyScalar(d.len + 0.8)); g.add(l);
  }
  return g;
}
