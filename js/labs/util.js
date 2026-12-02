// Shared helpers for the explore labs.
import * as THREE from 'three';
import {RWY} from '../sim/kdto.js';

// A pulsing gold hotspot attached to the aircraft (position in the aircraft frame).
export function hotspot(api, local, text) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,182,0,0.25)'; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#FFB600'; g.lineWidth = 10; g.beginPath(); g.arc(64, 64, 44, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#FFB600'; g.beginPath(); g.arc(64, 64, 16, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: t, depthTest: false, transparent: true, sizeAttenuation: false, fog: false}));
  s.scale.setScalar(0.05); s.renderOrder = 50; s.position.set(...local);
  api.addToAircraft(s);
  if (text) { const l = api.label(text, {size: 0.026}); l.position.set(local[0], local[1] + 0.45, local[2]); api.addToAircraft(l); s.userData.label = l; }
  s.pulse = (time) => { s.scale.setScalar(0.045 + 0.008 * Math.sin(time * 4)); };
  s.show = (on) => { s.visible = on; if (s.userData.label) s.userData.label.visible = on; };
  return s;
}

// Parked spot used by the ground labs: the training tie-down ramp east of runway 18L/36R (read off the NAIP
// image), nose west towards the taxiway.
export const PARK = {n: -300, e: 338, hdg: 270};
export const GEAR_UP = 1.05;   // aircraft origin height above the ground when parked

// Height for the aircraft origin when parked at (n, e): terrain plus the gear height.
export const groundUp = (api, n, e) => api.world.heightAt(n, e) + GEAR_UP;
