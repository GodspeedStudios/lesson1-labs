// app.js: loads the Denton scene once, shows the lab grid, and runs the chosen lab.
// Routes: #home and #lab-<n> (the older #/lab/<n> still works). Embeds in Godspeed Tutor as an iframe; events go to window.parent.
import * as THREE from 'three';
import {createScene, W, attitudeQuat} from './core/scene.js';
import {Player, progress} from './core/player.js';
import {LABS} from './labs/index.js';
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

function showHome() {
  if (player) { player.dispose(); player = null; }
  $('lab').hidden = true; $('home').hidden = false;
  const done = progress();
  $('lab-grid').innerHTML = LABS.map((l) => `<button class="lab-tile" data-n="${l.n}">
      <span class="num">LAB ${l.n}</span><h3>${l.title}</h3><p>${l.blurb}</p>
      <span class="meta"><span class="tag">${l.type}</span><span>${l.minutes} min</span>${done[l.id]?.done ? `<span class="done">✔ ${done[l.id].score}/${done[l.id].total}</span>` : ''}</span>
    </button>`).join('');
  $('lab-grid').querySelectorAll('.lab-tile').forEach((b) => b.addEventListener('click', () => { location.hash = `#lab-${b.dataset.n}`; }));
  ac.setPose(W(parked[0], parked[1], 1.05), attitudeQuat(RWY['36L'].hdgTrue, 0, 0));
  ac.setControls({rpm: 0});
}

async function showLab(n) {
  const meta = LABS.find((l) => l.n === n); if (!meta) { location.hash = '#home'; return; }
  if (player) { player.dispose(); player = null; }
  $('loading').hidden = false;
  const mod = await import(`./labs/${meta.file}`);
  $('loading').hidden = true;
  player = new Player(ctx, {...meta, ...mod.default}, (next) => { location.hash = next ? `#lab-${next}` : '#home'; });
  player.start();
}

function route() {
  const m = location.hash.match(/^#(?:\/lab\/|lab-)(\d+)/);
  if (m) showLab(+m[1]); else showHome();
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
