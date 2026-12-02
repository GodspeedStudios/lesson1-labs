// app.js: loads the Denton scene once, shows the lessons and their labs, and runs the chosen lab.
// Routes: #home, #<lesson key>-<n> (e.g. #lab-3 for Lesson 1 lab 3, #hazard-1 for the first Flight Hazards lab).
// The older #/lab/<n> form still opens Lesson 1. Embeds in Godspeed Tutor as an iframe; events go to window.parent.
import * as THREE from 'three';
import {createScene, W, attitudeQuat} from './core/scene.js';
import {Player, progress} from './core/player.js';
import {LESSONS} from './labs/index.js';
import {RWY} from './sim/kdto.js';

const $ = (id) => document.getElementById(id);
const ctx = await createScene($('scene'));
$('loading').hidden = true;
const {renderer, scene, camera, world, ac} = ctx;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

let player = null, homeT = 0;
const parked = RWY['36L'].at(-40, 0);   // holding short of 36L for the home screen
const link = (lesson, n) => `#${lesson.key}-${n}`;

function showHome() {
  if (player) { player.dispose(); player = null; }
  $('lab').hidden = true; $('home').hidden = false;
  const done = progress();
  $('lessons').innerHTML = LESSONS.map((L) => `<section class="lesson">
      <div class="lesson-head"><p class="kicker">${L.kicker}</p><h2>${L.title}</h2><p>${L.blurb}</p></div>
      <div class="lab-grid">${L.labs.map((l) => `<a class="lab-tile" href="${link(L, l.n)}">
        <span class="num">LAB ${l.n}</span><h3>${l.title}</h3><p>${l.blurb}</p>
        <span class="meta"><span class="tag">${l.type}</span><span>${l.minutes} min</span>${done[l.id]?.done ? `<span class="done">✔ ${done[l.id].score}/${done[l.id].total}</span>` : ''}</span>
      </a>`).join('')}</div></section>`).join('');
  ac.setPose(W(parked[0], parked[1], 1.05), attitudeQuat(RWY['36L'].hdgTrue, 0, 0));
  ac.setControls({rpm: 0});
}

async function showLab(lesson, n) {
  const meta = lesson.labs.find((l) => l.n === n); if (!meta) { location.hash = '#home'; return; }
  if (player) { player.dispose(); player = null; }
  $('loading').hidden = false;
  const mod = await import(`./labs/${meta.file}`);
  $('loading').hidden = true;
  player = new Player(ctx, {...meta, ...mod.default}, (next) => { location.hash = next ? link(lesson, next) : '#home'; });
  player.start();
}

function route() {
  const h = location.hash, old = h.match(/^#\/lab\/(\d+)/), m = h.match(/^#([a-z]+)-(\d+)$/);
  const lesson = old ? LESSONS[0] : m && LESSONS.find((L) => L.key === m[1]);
  if (lesson) showLab(lesson, +(old || m)[old ? 1 : 2]); else showHome();
}
window.addEventListener('hashchange', route);
route();

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (player) player.tick(dt);
  else {   // slow orbit around the parked aircraft behind the home screen
    homeT += dt * 0.05;
    const c = W(parked[0], parked[1], 1);
    camera.up.set(0, 1, 0); camera.fov = 45; camera.updateProjectionMatrix();
    camera.position.set(c.x + Math.cos(homeT) * 16, 5, c.z + Math.sin(homeT) * 16); camera.lookAt(c.x, 1.2, c.z);
  }
  world.update(camera);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
window.__labs = {ctx, get player() { return player; }};
