// scene.js: the 3D world shared by every lab. KDTO terrain (USGS 3DEP) with NAIP imagery, both runways with
// FAA markings, working PAPIs, sky, and the academy C172 with moving controls, livery and a live six-pack.
// World frame: metres, x = north, y = up, z = east (z = 0 at the 640 ft field datum).
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {RWY, papiUnits} from '../sim/kdto.js';
import {drawSixPack} from './panel.js';

export const W = (n, e, up = 0) => new THREE.Vector3(n, up, e);
const D2R = Math.PI / 180;

// Binary assets. The hosted build (tools/build_artifact.mjs) sets window.__labsPacked and ships each .bin/.glb as
// base64 text (<name>.b64.txt), because the Artifact host only serves web file types.
async function loadBinary(url) {
  if (!window.__labsPacked) return (await fetch(url)).arrayBuffer();
  const b64 = (await (await fetch(`${url}.b64.txt`)).text()).trim();
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

export async function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 90000);
  const horizon = new THREE.Color('#b8c6d3');
  scene.background = horizon.clone();
  scene.fog = new THREE.FogExp2(horizon.clone(), 0.000045);
  scene.add(new THREE.HemisphereLight(0xdfe9f3, 0x5d5a45, 1.5));
  const sun = new THREE.DirectionalLight(0xfff3e0, 1.9); sun.position.set(-3000, 6000, -2500); scene.add(sun);
  scene.add(makeSky(horizon));
  const [world, ac] = await Promise.all([buildKDTO(scene, renderer), loadC172(scene, renderer)]);
  return {renderer, scene, camera, world, ac};
}

function makeSky(horizon) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {top: {value: new THREE.Color('#3b6aa6')}, horizon: {value: horizon}},
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying vec3 vDir;
      void main(){ float h = vDir.y; vec3 c = mix(horizon, top, smoothstep(0.0, 0.5, h)); if (h < 0.0) c = horizon; gl_FragColor = vec4(c,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(70000, 32, 16), mat);
  m.onBeforeRender = (r, s, cam) => m.position.copy(cam.position);
  m.renderOrder = -10;
  return m;
}

// ------------------------------------------------------------------------------------------------ KDTO
async function buildKDTO(scene, renderer) {
  const tl = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = async (url) => { const t = await tl.loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };
  const [buf, overview, airport, r36R, r36L] = await Promise.all([
    loadBinary('assets/kdto/kdto_dem.bin'), tex('assets/kdto/kdto_overview.jpg'),
    tex('assets/kdto/kdto_airport.jpg'), tex('assets/kdto/rwy_18L36R.png'), tex('assets/kdto/rwy_18R36L.png')]);
  const dv = new DataView(buf);
  const nx = dv.getInt32(0, true), ny = dv.getInt32(4, true);
  const nN = dv.getFloat64(8, true), eW = dv.getFloat64(16, true), dN = dv.getFloat64(24, true), dE = dv.getFloat64(32, true);
  const H = new Float32Array(buf, 40, nx * ny);
  const heightAt = (n, e) => {
    const fy = (nN - n) / dN, fx = (e - eW) / dE;
    if (fx < 0 || fy < 0 || fx > nx - 1 || fy > ny - 1) return 0;
    const x0 = Math.min(Math.floor(fx), nx - 2), y0 = Math.min(Math.floor(fy), ny - 2), tx = fx - x0, ty = fy - y0;
    const a = H[y0 * nx + x0] * (1 - tx) + H[y0 * nx + x0 + 1] * tx, b = H[(y0 + 1) * nx + x0] * (1 - tx) + H[(y0 + 1) * nx + x0 + 1] * tx;
    return a * (1 - ty) + b * ty;
  };
  const group = new THREE.Group(); scene.add(group);

  // Terrain grid: north/south/east/west bounds, cells, texture.
  function grid(n1, n0, e0, e1, cells, map, offset, hole) {   // hole: [nMax, nMin, eMin, eMax] cells fully inside are skipped
    const vx = cells + 1, pos = new Float32Array(vx * vx * 3), uv = new Float32Array(vx * vx * 2), idx = [];
    for (let i = 0; i < vx; i++) for (let j = 0; j < vx; j++) {
      const n = n1 - (n1 - n0) * i / cells, e = e0 + (e1 - e0) * j / cells, k = i * vx + j;
      pos.set([n, heightAt(n, e) - 0.05, e], k * 3); uv.set([j / cells, 1 - i / cells], k * 2);
    }
    for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
      const a = i * vx + j, b = a + 1, c = a + vx, d = c + 1;
      if (hole) { const nA = n1 - (n1 - n0) * i / cells, nB = n1 - (n1 - n0) * (i + 1) / cells, eA = e0 + (e1 - e0) * j / cells, eB = e0 + (e1 - e0) * (j + 1) / cells;
        if (nA <= hole[0] && nB >= hole[1] && eA >= hole[2] && eB <= hole[3]) continue; }
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({map, roughness: 0.95, metalness: 0, polygonOffset: offset !== 0, polygonOffsetFactor: offset, polygonOffsetUnits: offset});
    return new THREE.Mesh(g, m);
  }
  group.add(grid(nN, nN - dN * (ny - 1), eW, eW + dE * (nx - 1), 240, overview, 0, [1700, -1700, -1500, 1900]));
  group.add(grid(1700, -1700, -1500, 1900, 170, airport, -1));
  // Beyond the 12 km imagery: a plain plain.
  const outer = new THREE.Mesh(new THREE.RingGeometry(8400, 80000, 64, 1).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({color: 0x8a8264, roughness: 1}));
  outer.position.y = -1; group.add(outer);
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(17000, 17000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({color: 0x8a8264, roughness: 1}));
  fill.position.y = -45; group.add(fill);   // below the lowest DEM point (about -32 m)

  // Runways (FAA ends), texture north end at the top.
  for (const [rw, map] of [[RWY['36R'], r36R], [RWY['36L'], r36L]]) {
    const s = rw.thr, f = rw.far, r = [rw.right[0] * rw.width / 2, rw.right[1] * rw.width / 2];
    const p = (n, e) => [n, 0.06, e];
    const pos = new Float32Array([...p(f[0] - r[0], f[1] - r[1]), ...p(f[0] + r[0], f[1] + r[1]), ...p(s[0] + r[0], s[1] + r[1]), ...p(s[0] - r[0], s[1] - r[1])]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
    g.setIndex([0, 3, 1, 1, 3, 2]); g.computeVertexNormals();
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({map, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3})));
  }

  // PAPIs: four units on the left of each runway end; colour follows the viewer's elevation angle.
  const papi = [];
  for (const name of ['36L', '36R', '18L', '18R']) {
    for (const u of papiUnits(RWY[name])) {
      const mat = new THREE.MeshBasicMaterial({color: 0xffffff, fog: false});
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.9), mat);
      m.position.set(u.n, 0.6, u.e); group.add(m);
      papi.push({rw: RWY[name], u, m, mat});
    }
  }
  const tmp = new THREE.Vector3();
  return {
    group, heightAt,
    update(camera) {
      for (const p of papi) {
        tmp.copy(camera.position).sub(p.m.position);
        const horiz = Math.hypot(tmp.x, tmp.z);
        const front = (tmp.x * p.rw.dir[0] + tmp.z * p.rw.dir[1]) < -20;
        const ang = Math.atan2(tmp.y, horiz) / D2R;
        p.mat.color.set(!front ? 0x333333 : ang > p.u.ang ? 0xfff6e0 : 0xff2a1a);
        p.m.scale.setScalar(Math.max(1, horiz / 600));
      }
    },
  };
}

// ------------------------------------------------------------------------------------------------ C172
// glTF frame: +x nose, +y up, +z right wing. Parts are nodes pivoting on their hinges.
const RUDDER_AXIS = new THREE.Vector3(-0.65, 0.76, 0).normalize();
export const EYE = new THREE.Vector3(-0.2247, 0.7054, -0.2225);
const PANEL = {center: new THREE.Vector3(0.4775, 0.392, -0.2366), w: 0.3914, h: 0.2724};

const LIVERY = /* glsl */`
  vec3 p = vLiv;
  float fus = step(abs(p.z), 0.72) * step(-5.3, p.x) * step(p.x, 2.4);
  float zs = -0.30 + max(0.0, -p.x - 1.5) * 0.12;
  float navy = fus * step(p.y, zs);
  float gold = fus * step(zs, p.y) * step(p.y, zs + 0.06);
  float fin = step(p.x, -4.45) * step(0.52, p.y) * step(abs(p.z), 0.22);
  float fing = fin * step(p.y, 0.61);
  navy = max(navy, fin * (1.0 - fing)); gold = max(gold, fing);
  float lum = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) / 0.75, 0.0, 1.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.0015, 0.011, 0.025) * lum, navy);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.468, 0.0) * lum, gold);
`;

async function loadC172(scene, renderer) {
  // Decoder files ship with the labs (vendor/draco) so a locked-down host does not need to fetch them from a CDN.
  // If WebAssembly is blocked there, fall back to the plain-JS decoder.
  // Embedded textures load through <img> (TextureLoader) rather than fetch(), which strict hosts can block for blob: URLs.
  const glb = await loadBinary('assets/models/c172.glb');
  const load = (type) => {
    const draco = new DRACOLoader().setDecoderPath('vendor/draco/').setDecoderConfig({type});
    const loader = new GLTFLoader().setDRACOLoader(draco)
      .register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return {name: 'img_textures'}; });
    return loader.parseAsync(glb.slice(0), '').finally(() => draco.dispose());
  };
  const gltf = await load('wasm').catch((err) => { console.warn('Draco WASM decoder failed, using JS decoder', err); return load('js'); });
  const group = new THREE.Group(); scene.add(group);
  const model = gltf.scene; group.add(model);
  const part = (n) => model.getObjectByName(n);
  const P = {};
  for (const n of ['Body', 'Interior', 'Prop', 'AileronL', 'AileronR', 'FlapL', 'FlapR', 'Elevator', 'Rudder', 'YokeL', 'YokeR']) {
    P[n] = part(n); if (P[n]) P[n].userData.rest = P[n].position.clone();
  }
  const aniso = renderer.capabilities.getMaxAnisotropy();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m, i) => {
      if (m.map) m.map.anisotropy = aniso;
      if (/Glass/i.test(m.name)) { m.transparent = true; m.opacity = m.name === 'Glass_MAT' ? 0.14 : 0.08; m.depthWrite = false; m.roughness = 0.05; }
      if (m.name === 'Body_MAT') {
        const mm = m.clone();
        let node = o; while (node.parent && !P[node.name] && node.parent !== model) node = node.parent;
        const piv = (P[node.name] && P[node.name].userData.rest) ? P[node.name].userData.rest.clone() : new THREE.Vector3();
        mm.onBeforeCompile = (sh) => {
          sh.uniforms.uPivot = {value: piv};
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uPivot; varying vec3 vLiv;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLiv = position + uPivot;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLiv;')
            .replace('#include <map_fragment>', `#include <map_fragment>\n${LIVERY}`);
        };
        mm.customProgramCacheKey = () => `liv${piv.x.toFixed(2)}${piv.y.toFixed(2)}${piv.z.toFixed(2)}`;
        if (Array.isArray(o.material)) o.material[i] = mm; else o.material = mm;
      }
    });
  });

  // Propeller disc for when the blades blur
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.99, 40).rotateY(Math.PI / 2),
    new THREE.MeshBasicMaterial({color: 0x222222, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false}));
  if (P.Prop) { disc.position.copy(P.Prop.userData.rest); disc.position.x += 0.03; } model.add(disc);

  // Live six-pack over the pilot-side gauges
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 712;
  const ptex = new THREE.CanvasTexture(canvas); ptex.colorSpace = THREE.SRGBColorSpace; ptex.anisotropy = aniso;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), new THREE.MeshBasicMaterial({map: ptex, toneMapped: false}));
  panel.position.copy(PANEL.center); panel.rotation.y = -Math.PI / 2; model.add(panel);
  let propAngle = 0, panelT = 0;

  const ac = {
    group, model, parts: P,
    setPose(pos, quat) { group.position.copy(pos); group.quaternion.copy(quat); group.updateMatrixWorld(); },
    // pitch/roll/yaw in -1..1 (pilot input), flaps deg, trim -1..1, rpm
    setControls({pitch = 0, roll = 0, yaw = 0, flaps = 0, trim = 0, rpm = 0}, dt = 0) {
      const ail = (v) => (v > 0 ? v * 15 : v * 20) * D2R;
      if (P.AileronL) P.AileronL.rotation.set(0, 0, ail(roll));                // left aileron down for a right roll
      if (P.AileronR) P.AileronR.rotation.set(0, 0, -(roll > 0 ? roll * 20 : roll * 15) * D2R);   // right aileron up for a right roll
      const fl = flaps * D2R;
      for (const f of ['FlapL', 'FlapR']) if (P[f]) {
        P[f].rotation.set(0, 0, fl);
        P[f].position.copy(P[f].userData.rest).add(new THREE.Vector3(-flaps / 30 * 0.14, -flaps / 30 * 0.04, 0));
      }
      const nu = Math.max(-20, Math.min(25, (pitch >= 0 ? pitch * 25 : pitch * 20) + trim * 12));
      if (P.Elevator) P.Elevator.rotation.set(0, 0, -nu * D2R);
      if (P.Rudder) P.Rudder.quaternion.setFromAxisAngle(RUDDER_AXIS, yaw * 16 * D2R);
      for (const y of ['YokeL', 'YokeR']) if (P[y]) {
        P[y].rotation.set(roll * 40 * D2R, 0, 0);
        P[y].position.copy(P[y].userData.rest); P[y].position.x -= pitch * 0.07;
      }
      const blur = Math.max(0, Math.min(1, (rpm - 300) / 500));
      propAngle = (propAngle + rpm / 60 * Math.PI * 2 * dt * (blur > 0.5 ? 0.07 : 1)) % (Math.PI * 2);
      if (P.Prop) { P.Prop.rotation.set(propAngle, 0, 0); P.Prop.visible = blur < 0.5; }
      disc.visible = blur > 0.01; disc.material.opacity = (this.cockpit ? 0.04 : 0.2) * blur;
    },
    cockpit: false,
    setCockpit(on) { this.cockpit = on; },
    drawPanel(f, dt) {
      panelT -= dt; if (panelT > 0) return; panelT = 1 / 20;
      drawSixPack(canvas.getContext('2d'), canvas.width, canvas.height, f); ptex.needsUpdate = true;
    },
  };
  return ac;
}

// NED attitude quaternion [w, x, y, z] (body FRD -> NED) to a three.js quaternion for the model.
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
function rotNED(q, v) {
  const [w, x, y, z] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
export function poseFromFrame(f, outPos, outQuat) {
  const X = rotNED(f.q, [1, 0, 0]), Y = rotNED(f.q, [0, 0, -1]), Z = rotNED(f.q, [0, 1, 0]);
  _x.set(X[0], -X[2], X[1]); _y.set(Y[0], -Y[2], Y[1]); _z.set(Z[0], -Z[2], Z[1]);
  _m.makeBasis(_x, _y, _z); outQuat.setFromRotationMatrix(_m);
  outPos.set(f.n, f.up, f.e);
}
// Quaternion for a simple attitude (heading true deg, pitch deg, roll deg) in the world frame.
export function attitudeQuat(hdg, pitch, roll, out = new THREE.Quaternion()) {
  const e = new THREE.Euler(roll * D2R, -hdg * D2R, pitch * D2R, 'YZX');
  return out.setFromEuler(e);
}
