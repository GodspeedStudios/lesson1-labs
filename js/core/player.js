// player.js: runs one lab. Two kinds:
//   replay  - a recorded flight (real physics) on a timeline; the player pauses at each teaching step, can ask a
//             "predict" question before revealing, and lets the student switch to a flawed version (What if?).
//   explore - the lab mounts its own interactive scene (sliders, buttons, clickable parts) and the steps are tasks.
// Both end with a short check. Progress is saved locally and posted to Godspeed Tutor (window.parent).
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {SCENARIOS, sampleAt} from '../sim/scenarios.js';
import {poseFromFrame, EYE, W, attitudeQuat} from './scene.js';
import {makeArrow, makeLabel, makeTrail, makeDashed, COLORS} from './overlays.js';
import {RWY, papiWhites} from '../sim/kdto.js';

const $ = (id) => document.getElementById(id);
const VIEW_LABELS = {chase: 'Aircraft', cockpit: 'Cockpit', side: 'Side', top: 'Overhead', tower: 'Tower', free: 'Explore', storm: 'Whole storm'};
const HUD = {
  ias: ['kt airspeed', (f) => Math.round(f.ias)], alt: ['ft altitude', (f) => Math.round(f.alt / 10) * 10],
  agl: ['ft above ground', (f) => Math.round(f.agl / 5) * 5], vs: ['fpm vertical', (f) => { const v = Math.round(f.vs / 10) * 10; return v > 0 ? `+${v}` : v; }],
  hdg: ['heading', (f) => String(Math.round(((f.hdg - 4) % 360 + 360) % 360) % 360).padStart(3, '0')],
  rpm: ['rpm', (f) => Math.round(f.rpm / 10) * 10], flaps: ['flaps', (f) => `${Math.round(f.flaps)}°`],
  pitch: ['pitch', (f) => `${f.pitch.toFixed(0)}°`], bank: ['bank', (f) => `${Math.abs(f.roll).toFixed(0)}° ${f.roll < -1 ? 'L' : f.roll > 1 ? 'R' : ''}`],
  g: ['load factor', (f) => `${f.g.toFixed(2)} g`], ball: ['ball', (f) => (Math.abs(f.ball) < 0.25 ? 'centred' : f.ball > 0 ? 'right' : 'left')],
  thr: ['throttle', (f) => `${Math.round(f.thr * 100)}%`],
  // microburst lessons: the wind the aircraft is in (the label changes with the direction)
  wind: ['kt wind', (f) => Math.round(Math.abs(f.hw || 0)), (f) => (Math.abs(f.hw || 0) < 1 ? 'kt wind' : f.hw > 0 ? 'kt headwind' : 'kt tailwind')],
  down: ['fpm downdraft', (f) => Math.round(Math.max(0, f.down || 0) / 10) * 10],
};
const STORE = 'godspeed.lesson1.labs';
export function progress() { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } }
function saveProgress(id, data) { try { const p = progress(); p[id] = {...(p[id] || {}), ...data}; localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ } }
let LESSON = {n: 1, id: 'lesson1'};   // the lesson of the lab that is open, for events
function emit(event, data) { try { window.parent?.postMessage({source: 'godspeed-labs', lesson: LESSON.n, lessonId: LESSON.id, event, ...data}, '*'); } catch { /* not embedded */ } }

export class Player {
  constructor(ctx, lab, onExit) {
    this.ctx = ctx; this.lab = lab; this.onExit = onExit;
    const opts = Object.fromEntries(Object.entries(lab.options || {}).map(([k, o]) => [k, o.default]));
    this.s = {t: 0, playing: false, speed: lab.defaultSpeed || 1, opts, ended: false, waiting: false, step: -1, shown: new Set(), variant: lab.defaultVariant,
      view: lab.defaultView || 'chase', toggles: new Set(lab.defaultToggles || []), look: {yaw: 0, pitch: -0.12}, answered: {}, calloutT: 0};
    this.cache = {}; this.disposers = []; this.sceneObjs = []; this.acObjs = []; this.picks = [];
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.frame = null;
    const {camera, renderer} = ctx;
    this.controls = new OrbitControls(camera, renderer.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08; this.controls.maxPolarAngle = Math.PI * 0.495;
    this.api = this.makeApi();
  }

  // ---------------------------------------------------------------------------------------------- lifecycle
  start() {
    const L = this.lab;
    $('lab').hidden = false; $('home').hidden = true; document.body.dataset.mode = L.mode;
    const lesson = L.lesson || {n: 1, id: 'lesson1', short: 'Lesson 1', labs: Array(10)};
    LESSON = lesson;
    $('lab-kicker').textContent = `${lesson.short} · Lab ${L.n} of ${lesson.labs.length} · ${L.type}`;
    $('lab-title').textContent = L.title;
    this.on($('back'), 'click', () => this.onExit());
    this.buildViews(); this.buildToggles(); this.buildHud();
    this.on($('btn-notes'), 'click', () => { const on = $('card').hidden; $('card').hidden = !on; $('btn-notes').setAttribute('aria-pressed', String(on)); });
    // cockpit look-around
    let drag = null; const el = this.ctx.renderer.domElement;
    this.on(el, 'pointerdown', (e) => { if (this.s.view === 'cockpit') drag = {x: e.clientX, y: e.clientY}; });
    this.on(window, 'pointerup', () => { drag = null; });
    this.on(window, 'pointermove', (e) => { if (!drag) return; const k = this.s.look;
      k.yaw = Math.max(-2.6, Math.min(2.6, k.yaw - (e.clientX - drag.x) * 0.004)); k.pitch = Math.max(-1.1, Math.min(0.9, k.pitch - (e.clientY - drag.y) * 0.004));
      drag = {x: e.clientX, y: e.clientY}; });
    this.on(el, 'dblclick', () => { this.s.look = {...(this.lab.cockpitLook || {yaw: 0, pitch: -0.12})}; });
    // clicking hotspots (a click, not a drag)
    let down = null; const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    this.on(el, 'pointerdown', (e) => { down = {x: e.clientX, y: e.clientY}; });
    this.on(el, 'pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || !this.picks.length) return;
      const r = el.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.ctx.camera);
      const objs = this.picks.filter((p) => p.obj.visible).map((p) => p.obj);
      const hit = ray.intersectObjects(objs, true)[0];
      if (hit) { let o = hit.object; const p = this.picks.find((q) => { let x = o; while (x) { if (x === q.obj) return true; x = x.parent; } return false; }); p?.fn(); }
    });

    if (L.mode === 'replay') {
      $('timeline').hidden = false; $('dock').hidden = true;
      this.on($('play'), 'click', () => this.togglePlay());
      this.on($('restart'), 'click', () => this.restart(true));
      $('speed').textContent = `${this.s.speed}×`;
      this.on($('speed'), 'click', () => { this.s.speed = this.s.speed === 1 ? 2 : this.s.speed === 2 ? 4 : this.s.speed === 4 ? 0.5 : 1; $('speed').textContent = `${this.s.speed}×`; });
      this.on($('scrub'), 'input', (e) => this.scrub(e.target.value / 1000));
      this.on(window, 'keydown', (e) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); this.togglePlay(); } });
      if (L.variants) {
        $('btn-whatif').hidden = false;
        this.on($('btn-whatif'), 'click', () => this.toggleWhatIf($('whatif').hidden));
        const box = $('variants'); box.innerHTML = '';
        $('variants-legend').textContent = L.variantsLabel || 'Compare';
        for (const [v, label] of Object.entries(L.variants)) {
          const lab = document.createElement('label');
          lab.innerHTML = `<input type="radio" name="variant" value="${v}" ${v === this.s.variant ? 'checked' : ''}> ${label}`;
          lab.querySelector('input').addEventListener('change', () => { this.setVariant(v); this.toggleWhatIf(false); this.s.playing = true; });
          box.appendChild(lab);
        }
        // extra scenario options (e.g. storm strength): changing one re-flies the current variant
        const ob = $('whatif-opts'); ob.innerHTML = '';
        for (const [k, o] of Object.entries(L.options || {})) {
          const fs = document.createElement('fieldset'); fs.innerHTML = `<legend>${o.label}</legend>`;
          for (const [v, label] of Object.entries(o.values)) {
            const lab = document.createElement('label');
            lab.innerHTML = `<input type="radio" name="opt-${k}" value="${v}" ${v === this.s.opts[k] ? 'checked' : ''}> ${label}`;
            lab.querySelector('input').addEventListener('change', () => { this.s.opts[k] = v; this.setVariant(this.s.variant); this.toggleWhatIf(false); this.s.playing = true; });
            fs.appendChild(lab);
          }
          ob.appendChild(fs);
        }
      } else $('btn-whatif').hidden = true;
      this.setVariant(this.s.variant);
      this.tickReplay(0);   // place the aircraft before the camera is set up
    } else {
      $('timeline').hidden = true; $('btn-whatif').hidden = true; $('dock').hidden = false; $('dock').innerHTML = '';
      this.explore = L.mount(this.api) || {};
      this.explore.update?.(0);
      this.s.step = 0; this.renderExploreCard(true);
    }
    this.setView(this.s.view, true);
    this.showIntro();
    emit('lab_opened', {lab: L.id});
  }

  dispose() {
    for (const d of this.disposers) d();
    this.explore?.dispose?.();
    this.lab.dispose?.(this.api);
    $('whatif-opts').innerHTML = ''; $('variants-legend').textContent = 'Compare'; $('speed').textContent = '1×';
    for (const o of this.sceneObjs) this.ctx.scene.remove(o);
    for (const o of this.acObjs) this.ctx.ac.group.remove(o);
    this.controls.dispose();
    $('callout').hidden = true; $('whatif').hidden = true; $('quiz').hidden = true; $('intro').hidden = true; $('card').hidden = false;
    $('btn-notes').setAttribute('aria-pressed', 'true');
    this.ctx.ac.setCockpit(false);
  }
  on(el, ev, fn) { el.addEventListener(ev, fn); this.disposers.push(() => el.removeEventListener(ev, fn)); }

  showIntro() {
    const I = this.lab.intro;
    $('intro-kicker').textContent = `Lab ${this.lab.n} · ${this.lab.item}`;
    $('intro-title').innerHTML = `${I.lead} <strong>${I.emph}</strong>`;
    $('intro-body').textContent = I.body;
    $('intro-goals').innerHTML = (I.goals || []).map((g) => `<li>${g}</li>`).join('');
    $('intro').hidden = false;
    const go = () => { $('intro').hidden = true; if (this.lab.mode === 'replay') { this.s.playing = !this.s.waiting; } };
    $('start').onclick = go;
  }

  // ---------------------------------------------------------------------------------------------- API for labs
  makeApi() {
    const self = this, {ctx} = this;
    const dock = {
      clear() { $('dock').innerHTML = ''; },
      box(label) { const d = document.createElement('div'); d.className = 'ctl'; d.innerHTML = label ? `<label>${label}</label>` : ''; $('dock').appendChild(d); return d; },
      slider(label, min, max, step, value, fmt, onInput) {
        const d = dock.box(`${label} <output></output>`), out = d.querySelector('output');
        const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = value;
        const upd = () => { out.textContent = fmt(+r.value); onInput(+r.value); };
        r.addEventListener('input', upd); d.appendChild(r); upd();
        return {el: r, set(v) { r.value = v; upd(); }};
      },
      buttons(label, options, value, onChange) {
        const d = dock.box(label), row = document.createElement('div'); row.className = 'row'; d.appendChild(row);
        const btns = Object.entries(options).map(([v, t]) => {
          const b = document.createElement('button'); b.textContent = t; b.dataset.v = v; b.classList.toggle('on', v === String(value));
          b.addEventListener('click', () => { btns.forEach((x) => x.classList.toggle('on', x === b)); onChange(v); }); row.appendChild(b); return b;
        });
        return {set(v) { btns.forEach((x) => x.classList.toggle('on', x.dataset.v === String(v))); }};
      },
      pad(label, caption, onMove) {   // 2D yoke pad: x = roll (-1..1), y = pitch (+1 = pull back)
        const d = dock.box(label), pad = document.createElement('div'); pad.className = 'pad'; pad.innerHTML = '<i></i>';
        const cap = document.createElement('div'); cap.className = 'pad-caption'; cap.textContent = caption; d.append(pad, cap);
        const knob = pad.querySelector('i'); let active = false;
        const set = (x, y, notify = true) => { knob.style.left = `${50 + x * 40}%`; knob.style.top = `${50 + y * 40}%`; if (notify) onMove(x, y); };
        const fromEvent = (e) => { const r = pad.getBoundingClientRect(); return [Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) / 0.4)), Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) / 0.4))]; };
        pad.addEventListener('pointerdown', (e) => { active = true; pad.setPointerCapture(e.pointerId); set(...fromEvent(e)); });
        pad.addEventListener('pointermove', (e) => { if (active) set(...fromEvent(e)); });
        pad.addEventListener('pointerup', () => { active = false; set(0, 0); });
        return {set};
      },
      html(markup) { const d = dock.box(''); d.innerHTML = markup; return d; },
    };
    return {
      THREE, ctx, ac: ctx.ac, world: ctx.world, scene: ctx.scene, camera: ctx.camera, W, attitudeQuat, dock,
      state: {}, controls: this.controls,
      say: (text, secs = 2.5, warn = false) => self.say(text, secs, warn),
      setView: (v) => self.setView(v),
      view: () => self.s.view,
      playback: () => ({playing: self.s.playing, speed: self.s.speed, t: self.s.t, variant: self.s.variant, opts: self.s.opts}),
      add(obj) { ctx.scene.add(obj); self.sceneObjs.push(obj); return obj; },
      addToAircraft(obj) { ctx.ac.group.add(obj); self.acObjs.push(obj); return obj; },
      arrow: makeArrow, label: makeLabel, trail: makeTrail, dashed: makeDashed, COLORS,
      setPose(n, e, up, hdg, pitch = 0, roll = 0) {
        const before = self.pos.clone();
        self.pos.copy(W(n, e, up)); attitudeQuat(hdg, pitch, roll, self.quat); ctx.ac.setPose(self.pos, self.quat);
        if (self.s.view === 'free') { const d = self.pos.clone().sub(before); ctx.camera.position.add(d); self.controls.target.add(d); }
      },
      setFrame(f) { self.frame = f; },
      // camera to a point on the aircraft: both arguments in the aircraft frame (x nose, y up, z right wing)
      focus(localTarget, localCam) {
        const g = ctx.ac.group; g.updateMatrixWorld();
        self.controls.target.copy(g.localToWorld(new THREE.Vector3(...localTarget)));
        ctx.camera.position.copy(g.localToWorld(new THREE.Vector3(...localCam)));
      },
      setLook(yaw, pitch, fov) { self.s.look = {yaw, pitch}; if (fov) { ctx.camera.fov = fov; ctx.camera.updateProjectionMatrix(); } },
      onPick(obj, fn) { self.picks.push({obj, fn}); },
      freeTarget: new THREE.Vector3(),
      next: () => self.nextExploreStep(),
      refresh: () => self.renderExploreCard(true),
      sim: SCENARIOS, sampleAt,
    };
  }

  // ---------------------------------------------------------------------------------------------- views
  buildViews() {
    const box = $('views'); box.innerHTML = '';
    for (const v of this.lab.views) {
      const b = document.createElement('button'); b.textContent = VIEW_LABELS[v]; b.dataset.view = v;
      b.addEventListener('click', () => this.setView(v)); box.appendChild(b);
    }
  }
  setView(v, initial = false) {
    const {camera} = this.ctx; this.s.view = v;
    document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    this.ctx.ac.setCockpit(v === 'cockpit');
    const orbit = this.lab.orbitViews?.[v];   // a lab-defined fixed point to orbit, e.g. the whole storm
    const c = this.controls; c.enabled = v === 'chase' || v === 'free' || !!orbit;
    camera.up.set(0, 1, 0);
    if (orbit) {
      camera.fov = orbit.fov || 42; c.minDistance = orbit.min || 50; c.maxDistance = orbit.max || 30000;
      c.target.copy(W(...orbit.target)); camera.position.copy(W(...orbit.pos));
    } else if (v === 'chase') {
      camera.fov = 50; c.minDistance = 5; c.maxDistance = 3000;
      const [back, up, side] = this.lab.chaseOffset || [22, 8, 14];   // metres behind, above, to the left
      const {fwd, left} = this.basis();
      c.target.copy(this.pos);
      camera.position.copy(this.pos).add(fwd.multiplyScalar(-back)).add(left.multiplyScalar(side)).add(new THREE.Vector3(0, up, 0));
    } else if (v === 'free') {
      camera.fov = 45; c.minDistance = 3; c.maxDistance = 400;
      const f = this.lab.freeCam || {target: [0, 0.5, 0], pos: [-9, 4, -11]};
      c.target.copy(this.pos).add(new THREE.Vector3(...f.target)); camera.position.copy(this.pos).add(new THREE.Vector3(...f.pos));
    } else if (v === 'cockpit') { camera.fov = this.lab.cockpitFov || 70; this.s.look = {...(this.lab.cockpitLook || {yaw: 0, pitch: -0.12})}; }
    else if (v === 'side') camera.fov = this.lab.sideFov || 28;
    else if (v === 'top') { camera.fov = 40; camera.up.set(1, 0, 0); }
    else if (v === 'tower') camera.fov = 30;
    camera.updateProjectionMatrix();
    $('hint').textContent = v === 'cockpit' ? 'Drag to look around · Double-click to look ahead' : c.enabled ? 'Drag to orbit · Scroll to zoom' : '';
    if (!initial) emit('view', {lab: this.lab.id, view: v});
  }
  basis() {   // horizontal forward and left unit vectors of the aircraft
    const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat); fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(1, 0, 0); fwd.normalize();
    return {fwd, left: new THREE.Vector3(0, 1, 0).cross(fwd).normalize()};
  }

  updateCamera(dt) {
    const {camera} = this.ctx, v = this.s.view, p = this.pos;
    if (this.lab.orbitViews?.[v]) this.controls.update();
    else if (v === 'chase' || v === 'free') {
      if (v === 'chase') { camera.position.add(p.clone().sub(this.controls.target)); this.controls.target.copy(p); }
      this.controls.update();
    } else if (v === 'cockpit') {
      camera.position.copy(EYE).applyMatrix4(this.ctx.ac.group.matrixWorld);
      camera.quaternion.copy(this.quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.s.look.pitch, -Math.PI / 2 + this.s.look.yaw, 0, 'YXZ')));
    } else if (v === 'side') {
      // on the aircraft's left, level with it: the nose points to the left of the screen
      const {fwd, left} = this.basis(), d = this.lab.sideDist || 55;
      camera.position.copy(p).add(left.multiplyScalar(d)).add(new THREE.Vector3(0, 1.5, 0));
      camera.lookAt(p);
      void fwd;
    } else if (v === 'top') {
      const T = this.lab.topCam || {center: [p.x, p.z], height: 2500, follow: true};
      const cx = T.follow ? p.x : T.center[0], cz = T.follow ? p.z : T.center[1];
      camera.position.set(cx - 0.01, T.height, cz); camera.lookAt(cx, 0, cz);
    } else if (v === 'tower') {
      camera.position.set(120, 28, 470); camera.lookAt(p);
      const dist = camera.position.distanceTo(p);
      camera.fov = Math.max(3, Math.min(60, 2 * Math.atan(30 / dist) * 180 / Math.PI)); camera.updateProjectionMatrix();
    }
  }

  // ---------------------------------------------------------------------------------------------- toggles + overlays
  buildToggles() {
    const box = $('toggles'); box.innerHTML = '';
    for (const t of this.lab.toggles || []) {
      const b = document.createElement('button'); b.className = 'pill'; b.textContent = t.label; b.dataset.id = t.id;
      b.setAttribute('aria-pressed', String(this.s.toggles.has(t.id)));
      b.addEventListener('click', () => this.setToggle(t.id, !this.s.toggles.has(t.id)));
      box.appendChild(b);
    }
    // built-in overlays
    const fx = this.fx = {};
    if (this.has('forces')) {
      fx.forces = {};
      for (const k of ['lift', 'weight', 'thrust', 'drag']) {
        const a = makeArrow(COLORS[k], 0.09); this.ctx.scene.add(a); this.sceneObjs.push(a);
        const l = makeLabel(k[0].toUpperCase() + k.slice(1), {size: 0.026}); this.ctx.scene.add(l); this.sceneObjs.push(l);
        fx.forces[k] = {a, l};
      }
    }
    if (this.has('lift')) {
      fx.lift = {};
      for (const [k, col, txt] of [['total', COLORS.lift, 'Total lift'], ['vert', 0xffffff, 'Vertical part: holds you up'], ['horiz', COLORS.gold, 'Horizontal part: turns you']]) {
        const a = makeArrow(col, 0.08); this.ctx.scene.add(a); this.sceneObjs.push(a);
        const l = makeLabel(txt, {size: 0.026}); this.ctx.scene.add(l); this.sceneObjs.push(l);
        fx.lift[k] = {a, l};
      }
    }
  }
  has(id) { return (this.lab.toggles || []).some((t) => t.id === id); }
  setToggle(id, on) {
    if (on) this.s.toggles.add(id); else this.s.toggles.delete(id);
    document.querySelectorAll('#toggles .pill').forEach((b) => b.setAttribute('aria-pressed', String(this.s.toggles.has(b.dataset.id))));
    if (this.trail && id === 'trail') this.trail.visible = on;
    this.lab.onToggle?.(this.api, id, on);
  }
  updateOverlays(f) {
    const tg = this.s.toggles, fx = this.fx;
    if (fx.forces) {
      const show = tg.has('forces') && f;
      for (const k in fx.forces) { fx.forces[k].a.visible = !!show; fx.forces[k].l.visible = !!show; }
      if (show) {
        const a = (f.alpha || 0) * Math.PI / 180, q = this.quat, P = this.pos, sc = 5 / 9807;
        const dirs = {lift: new THREE.Vector3(Math.sin(a), Math.cos(a), 0).applyQuaternion(q), drag: new THREE.Vector3(-Math.cos(a), Math.sin(a), 0).applyQuaternion(q),
          thrust: new THREE.Vector3(1, 0, 0).applyQuaternion(q), weight: new THREE.Vector3(0, -1, 0)};
        const mags = {lift: Math.max(f.lift, 0), drag: Math.max(f.drag, 0) * 3, thrust: Math.max(f.thrust, 0) * 3, weight: 9807};
        const origin = {lift: P.clone().add(new THREE.Vector3(0, 0.9, 0).applyQuaternion(q)), weight: P.clone(), thrust: P.clone().add(new THREE.Vector3(2.4, 0, 0).applyQuaternion(q)), drag: P.clone().add(new THREE.Vector3(-1.2, 0.2, 0).applyQuaternion(q))};
        for (const k in dirs) {
          const L = mags[k] * sc; fx.forces[k].a.set(origin[k], dirs[k], L);
          fx.forces[k].a.visible = L > 0.4; fx.forces[k].l.visible = L > 0.4;   // hide forces too small to read
          fx.forces[k].l.position.copy(origin[k]).add(dirs[k].clone().multiplyScalar(L + 0.6));
        }
      }
    }
    if (fx.lift) {
      const show = tg.has('lift') && f;
      for (const k in fx.lift) { fx.lift[k].a.visible = !!show; fx.lift[k].l.visible = !!show; }
      if (show) {
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat), L = 4.5 * f.g, base = this.pos.clone().add(up.clone().multiplyScalar(1.2));
        const vert = new THREE.Vector3(0, up.y, 0), horiz = new THREE.Vector3(up.x, 0, up.z);
        fx.lift.total.a.set(base, up, L); fx.lift.total.l.position.copy(base).add(up.clone().multiplyScalar(L + 0.8));
        fx.lift.vert.a.set(base, vert, L * vert.length()); const away = horiz.lengthSq() > 1e-4 ? horiz.clone().normalize().multiplyScalar(-3.2) : new THREE.Vector3();
        fx.lift.vert.l.position.copy(base).add(new THREE.Vector3(0, L * vert.length() * 0.8, 0)).add(away);
        fx.lift.horiz.a.set(base, horiz.lengthSq() > 1e-6 ? horiz : new THREE.Vector3(1, 0, 0), L * horiz.length());
        fx.lift.horiz.l.position.copy(base).add(horiz.clone().multiplyScalar(L + 1)).add(new THREE.Vector3(0, -0.9, 0));
      }
    }
  }

  // ---------------------------------------------------------------------------------------------- HUD
  buildHud() {
    const keys = this.lab.hud || [];
    $('hud').innerHTML = keys.map((k) => (k === 'papi'
      ? '<div class="chip papi"><div class="lamps" id="hud-papi"><i></i><i></i><i></i><i></i></div><span>PAPI</span></div>'
      : `<div class="chip" id="hud-${k}"><b>-</b><span>${HUD[k][0]}</span></div>`)).join('');
    $('hud').hidden = keys.length === 0;
  }
  updateHud(f) {
    if (!f) return;
    for (const k of this.lab.hud || []) {
      if (k === 'papi') {
        const w = papiWhites(RWY['36L'], f.n, f.e, f.up + 1);
        const lamps = $('hud-papi')?.children; if (!lamps) continue;
        for (let i = 0; i < 4; i++) lamps[i].classList.toggle('red', i >= w);
        continue;
      }
      const el = $(`hud-${k}`); if (el) el.querySelector('b').textContent = HUD[k][1](f);
      if (el && HUD[k][2]) el.querySelector('span').textContent = HUD[k][2](f);
      if (el && k === 'ias') el.classList.toggle('warn', !!f.stall);
    }
  }
  say(text, secs = 2.5, warn = false) { const c = $('callout'); c.textContent = text; c.classList.toggle('warn', warn); c.hidden = false; this.s.calloutT = secs; }

  // ---------------------------------------------------------------------------------------------- replay
  setVariant(v) {
    this.s.variant = v;
    const key = `${v}|${JSON.stringify(this.s.opts)}`;
    if (!this.cache[key]) this.cache[key] = SCENARIOS[this.lab.scenario](v, {...this.s.opts, ground: this.ctx.world.heightAt});
    this.rec = this.cache[key];
    // steps resolved to times for this recording
    const mk = (id) => (id === 'start' ? 0 : id === 'end' ? this.rec.tEnd - 0.05 : typeof id === 'number' ? id : this.rec.markers.find((m) => m.id === id)?.t);
    this.steps = this.lab.steps.map((s, i) => ({...s, i, time: mk(s.at)})).filter((s) => s.time !== undefined).sort((a, b) => a.time - b.time);
    // flight-path trail
    if (this.trail) { this.ctx.scene.remove(this.trail); }
    this.trail = makeTrail(this.rec.frames.filter((_, i) => i % 3 === 0).map((f) => W(f.n, f.e, f.up)), COLORS.gold, 0.85);
    this.trail.visible = this.s.toggles.has('trail'); this.ctx.scene.add(this.trail); this.sceneObjs.push(this.trail);
    this.lab.onRecording?.(this.api, this.rec, v);
    this.buildMarkers(); this.restart(false);
  }
  isDefault() { return this.s.variant === this.lab.defaultVariant; }
  restart(play = true) {
    Object.assign(this.s, {t: 0, ended: false, waiting: false, step: -1, playing: play}); this.s.shown.clear(); this.cardKey = '';
    if (this.isDefault() && this.steps[0]?.time === 0) { this.s.step = 0; this.s.shown.add(0); this.s.waiting = true; this.s.playing = false; }
  }
  togglePlay() { if (this.s.ended) { this.restart(true); return; } this.s.playing = !this.s.playing; if (this.s.playing) this.s.waiting = false; }
  scrub(k) {
    this.s.t = k * this.rec.tEnd; this.s.ended = this.s.t >= this.rec.tEnd; this.s.waiting = false;
    this.s.shown = new Set(this.steps.filter((s) => s.time <= this.s.t).map((s) => s.i));
    this.s.step = Math.max(-1, ...this.steps.filter((s) => s.time <= this.s.t).map((s, j) => j));
  }
  buildMarkers() {
    const el = $('markers'); el.innerHTML = '';
    const shown = new Set(this.lab.markers || this.rec.markers.map((m) => m.id));
    let alt = false;
    for (const m of this.rec.markers) {
      if (!shown.has(m.id)) continue;
      const d = document.createElement('div'); d.className = `m${alt ? ' alt' : ''}`; alt = !alt;
      d.style.left = `${(m.t / this.rec.tEnd) * 100}%`; d.innerHTML = `<span>${m.label}</span>`; el.appendChild(d);
    }
  }
  tickReplay(dt) {
    const s = this.s, r = this.rec;
    if (s.playing) {
      const prev = s.t; s.t += dt * s.speed;
      for (const m of r.markers) if (prev < m.t && s.t >= m.t && this.lab.callouts?.[m.id]) this.say(this.lab.callouts[m.id], 2.5, m.id === 'ga');
      if (this.isDefault()) {
        for (let j = 0; j < this.steps.length; j++) {
          const st = this.steps[j];
          if (prev < st.time && s.t >= st.time && !s.shown.has(st.i)) {
            s.t = st.time; s.playing = false; s.waiting = true; s.shown.add(st.i); s.step = j;
            if (st.view) this.setView(st.view); if (st.toggles) for (const t of st.toggles) this.setToggle(t, true); if (st.speed) { s.speed = st.speed; $('speed').textContent = `${s.speed}×`; }
            emit('step', {lab: this.lab.id, step: st.i}); break;
          }
        }
      }
      if (s.t >= r.tEnd) { s.t = r.tEnd; s.playing = false; s.ended = true; }
    }
    const f = sampleAt(r, s.t); this.frame = f;
    poseFromFrame(f, this.pos, this.quat); this.ctx.ac.setPose(this.pos, this.quat);
    this.ctx.ac.setControls({pitch: f.cp, roll: f.cr, yaw: f.cy, flaps: f.flaps, trim: f.trim, rpm: f.rpm}, s.playing ? dt * s.speed : 0);
    $('play').classList.toggle('playing', s.playing);
    $('fill').style.width = `${(s.t / r.tEnd) * 100}%`;
    if (document.activeElement !== $('scrub')) $('scrub').value = Math.round((s.t / r.tEnd) * 1000);
    if (this.trail) this.trail.setProgress(s.t / r.tEnd);
    this.lab.update?.(this.api, f, s.t, dt);
    this.renderReplayCard();
  }

  dots(k, n) { return `<div class="step-dots">${Array.from({length: n}, (_, i) => `<i class="${i <= k ? 'on' : ''}"></i>`).join('')}</div>`; }
  cardBody(st) {
    const rows = st.rows ? `<dl>${st.rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>` : '';
    return `<h2>${st.title}</h2>${st.body ? `<p>${st.body}</p>` : ''}${rows}
      ${st.why ? `<div class="why"><b>WHY IT MATTERS</b><span>${st.why}</span></div>` : ''}
      ${st.trap ? `<div class="trap"><b>COMMON MISTAKE</b><span>${st.trap}</span></div>` : ''}`;
  }
  predictHtml(st, key) {
    const P = st.predict; if (!P) return '';
    const ans = this.s.answered[key];
    const opts = P.options.map((o, i) => `<button class="choice ${ans !== undefined ? (i === P.answer ? 'right' : i === ans ? 'wrong' : '') : ''}" data-i="${i}" ${ans !== undefined ? 'disabled' : ''}>${o}</button>`).join('');
    return `<div class="why"><b>PREDICT</b><span>${P.q}</span></div><div class="choices">${opts}</div>${ans !== undefined ? `<p class="reveal">${ans === P.answer ? '✔ ' : ''}${P.reveal}</p>` : ''}`;
  }
  bindPredict(card, st, key, rerender) {
    card.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
      this.s.answered[key] = +b.dataset.i; emit('predict', {lab: this.lab.id, step: key, correct: +b.dataset.i === st.predict.answer}); rerender();
    }));
  }
  renderReplayCard() {
    const s = this.s, n = this.steps.length;
    const key = `${s.step}|${s.waiting}|${s.ended}|${s.variant}|${JSON.stringify(s.opts)}|${JSON.stringify(s.answered)}`;
    if (key === this.cardKey) return; this.cardKey = key;
    const card = $('card'), L = this.lab;
    if (!this.isDefault()) {
      let note = L.variantNotes?.[s.variant];
      if (typeof note === 'function') note = note(this.rec, s.ended);   // notes that depend on what happened in this flight
      note = note || {title: L.variants[s.variant], body: ''};
      card.innerHTML = `<p class="kicker">What if · compare</p>${this.cardBody(note)}
        ${s.ended ? `<div class="actions"><button class="cta" id="b-again">Watch again</button><button class="cta ghost" id="b-back">Back to the correct way</button></div>` : ''}`;
      card.querySelector('#b-again')?.addEventListener('click', () => this.restart(true));
      card.querySelector('#b-back')?.addEventListener('click', () => { this.setVariant(L.defaultVariant); document.querySelector(`#variants input[value="${L.defaultVariant}"]`).checked = true; this.s.playing = true; });
      return;
    }
    if (s.ended) {
      const sum = typeof L.summary === 'function' ? L.summary(this.rec) : L.summary;
      card.innerHTML = `${this.dots(n, n)}<p class="kicker">Wrap-up</p>${this.cardBody(sum)}
        <div class="actions"><button class="cta" id="b-quiz">Check your understanding</button><button class="cta ghost" id="b-again">Watch again</button>
        ${L.variants ? '<button class="cta ghost" id="b-what">What if?</button>' : ''}</div>`;
      card.querySelector('#b-quiz').addEventListener('click', () => this.openQuiz());
      card.querySelector('#b-again').addEventListener('click', () => this.restart(true));
      card.querySelector('#b-what')?.addEventListener('click', () => this.toggleWhatIf(true));
      return;
    }
    if (s.step < 0) { card.innerHTML = `<p class="kicker">${L.item}</p><h2>${L.title}</h2><p>Press play to start.</p>`; return; }
    const st = this.steps[s.step], needAnswer = st.predict && this.s.answered[st.i] === undefined;
    card.innerHTML = `${this.dots(s.step, n)}<p class="kicker">Step ${s.step + 1} of ${n}</p>${this.cardBody(st)}${this.predictHtml(st, st.i)}
      ${s.waiting ? `<div class="actions"><button class="cta" id="b-cont" ${needAnswer ? 'disabled' : ''}>${needAnswer ? 'Choose an answer' : 'Continue'}</button></div>` : ''}`;
    this.bindPredict(card, st, st.i, () => { this.cardKey = ''; });
    card.querySelector('#b-cont')?.addEventListener('click', () => { s.waiting = false; s.playing = true; });
  }
  toggleWhatIf(open) { $('whatif').hidden = !open; $('btn-whatif').setAttribute('aria-expanded', String(open)); }

  // ---------------------------------------------------------------------------------------------- explore
  nextExploreStep() { if (this.s.step < this.lab.steps.length - 1) { this.s.step++; this.renderExploreCard(true); emit('step', {lab: this.lab.id, step: this.s.step}); } }
  renderExploreCard(force = false) {
    const L = this.lab, s = this.s, n = L.steps.length, st = L.steps[s.step];
    const done = st.done ? !!st.done(this.api) : true;
    const key = `${s.step}|${done}|${JSON.stringify(s.answered)}`;
    if (!force && key === this.cardKey) return; this.cardKey = key;
    if (st.view && force && this._viewStep !== s.step) { this._viewStep = s.step; this.setView(st.view); }
    if (force) { L.onStep?.(this.api, s.step); st.enter?.(this.api); }
    const last = s.step === n - 1, needAnswer = st.predict && s.answered[`e${s.step}`] === undefined;
    const card = $('card');
    card.innerHTML = `${this.dots(s.step, n)}<p class="kicker">Step ${s.step + 1} of ${n}</p>${this.cardBody(st)}
      ${st.task ? `<div class="task ${done ? 'ok' : ''}"><i></i><span>${st.task}</span></div>` : ''}
      ${this.predictHtml(st, `e${s.step}`)}
      <div class="actions">${s.step > 0 ? '<button class="cta ghost" id="b-prev">Back</button>' : ''}
      ${last ? `<button class="cta" id="b-quiz" ${(!done || needAnswer) ? 'disabled' : ''}>Check your understanding</button>`
        : `<button class="cta" id="b-next" ${(!done || needAnswer) ? 'disabled' : ''}>Next</button>`}</div>`;
    this.bindPredict(card, st, `e${s.step}`, () => { this.cardKey = ''; this.renderExploreCard(); });
    card.querySelector('#b-next')?.addEventListener('click', () => this.nextExploreStep());
    card.querySelector('#b-prev')?.addEventListener('click', () => { s.step--; this.renderExploreCard(true); });
    card.querySelector('#b-quiz')?.addEventListener('click', () => this.openQuiz());
  }

  // ---------------------------------------------------------------------------------------------- quiz
  openQuiz() {
    const Q = this.lab.quiz, box = $('quiz-card'); let i = 0, score = 0, picked = null;
    const render = () => {
      if (i >= Q.length) {
        saveProgress(this.lab.id, {done: true, score, total: Q.length});
        emit('lab_complete', {lab: this.lab.id, score, total: Q.length});
        box.innerHTML = `<p class="kicker">Lab ${this.lab.n} complete</p><div class="score">${score} / ${Q.length}</div>
          <p>${score === Q.length ? 'Spot on.' : 'Have a look back at anything you missed, then try the next lab.'}</p>
          <div class="actions"><button class="cta" id="q-next">${this.lab.n < LESSON.labs.length ? 'Next lab' : 'All labs'}</button><button class="cta ghost" id="q-close">Stay here</button></div>`;
        box.querySelector('#q-next').onclick = () => { $('quiz').hidden = true; this.onExit(this.lab.n < LESSON.labs.length ? this.lab.n + 1 : null); };
        box.querySelector('#q-close').onclick = () => { $('quiz').hidden = true; };
        return;
      }
      const q = Q[i];
      box.innerHTML = `<p class="kicker">Check your understanding · ${i + 1} of ${Q.length}</p><h3>${q.q}</h3>
        <div class="choices">${q.options.map((o, j) => `<button class="choice ${picked !== null ? (j === q.answer ? 'right' : j === picked ? 'wrong' : '') : ''}" data-j="${j}" ${picked !== null ? 'disabled' : ''}>${o}</button>`).join('')}</div>
        ${picked !== null ? `<p class="reveal">${q.why}</p><div class="actions"><button class="cta" id="q-go">${i + 1 < Q.length ? 'Next question' : 'Finish'}</button></div>` : ''}`;
      box.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => { picked = +b.dataset.j; if (picked === q.answer) score++; render(); }));
      box.querySelector('#q-go')?.addEventListener('click', () => { i++; picked = null; render(); });
    };
    $('quiz').hidden = false; render();
  }

  // ---------------------------------------------------------------------------------------------- frame
  tick(dt) {
    if (this.lab.mode === 'replay') this.tickReplay(dt);
    else { this.explore.update?.(dt); if (this.s.step >= 0) this.renderExploreCard(); }
    const f = this.frame;
    const cam = this.ctx.camera, zoom = cam.aspect < 0.8 ? 0.6 : 1;   // portrait phones: widen the view
    if (cam.zoom !== zoom) { cam.zoom = zoom; cam.updateProjectionMatrix(); }
    this.updateCamera(dt);
    this.updateOverlays(f);
    if (f) { this.updateHud(f); if (this.s.view === 'cockpit') this.ctx.ac.drawPanel(f, dt); }
    if (this.s.calloutT > 0) { this.s.calloutT -= dt; if (this.s.calloutT <= 0) $('callout').hidden = true; }
  }
}
