import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { generateTown, burgParams } from './generate.js';
import { fromWatabou } from './watabou.js';
import { assignUses } from './uses.js';
import { buildTown, setupLights } from './render.js';
import { makeLabels } from './labels.js';
import { PixelPass } from './pixel.js';

// Mangubat, from the burg panel (pop. 13,865, capital, port, citadel, walls, plaza, river).
// Ward names are the ones Watabou gave it; the seed is a stand-in until FMG passes its own.
const SAMPLE = {
  name: 'Mangubat', population: '13865', size: '45', seed: 'mangubat-2023', river: '1', coast: '1', sea: '0',
  farms: '1', citadel: '1', urban_castle: '0', hub: '0', plaza: '1', greens: '1', temple: '1', walls: '1', shantytown: '0',
  districts: 'Middle Village|Purple Heath|Freegate|Redtide Brook|Dawngrove|Northern Docks|Skywood Bridge|Little Docks',
};

const canvas = document.getElementById('view');
const labelLayer = document.getElementById('labels');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const persp = new THREE.PerspectiveCamera(40, 1, 2, 20000);
const iso = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 20000);
let camera = persp;
const controls = new OrbitControls(camera, canvas);
const q0 = new URLSearchParams(location.search);
const treeMix = Object.fromEntries((q0.get('trees') || 'spruce:2,broadleaf:1,palm:1').split(',').map(s => { const [k, w] = s.split(':'); return [k, +(w || 1)]; }));
let pixel = q0.get('pixel') === '1', pixelSize = +(q0.get('px') || 3);
let isoHalf = 300;
function fitIso(R) { isoHalf = R * 0.8; resize(); }
controls.enableDamping = true;
controls.maxPolarAngle = 1.38;
controls.screenSpacePanning = false;

let town = null, updateLabels = () => {}, applyLights = null, theme = new URLSearchParams(location.search).get('theme') || 'day';

async function show(model) {
  if (town) { scene.remove(town.root); dispose(town.root); }
  scene.children.filter(o => o.isLight).forEach(l => scene.remove(l));
  town = await buildTown(assignUses(model), { treeMix, detail: q0.get('detail') === '0' ? 0 : 1 });
  scene.add(town.root);
  applyLights = setupLights(scene, model.radius);
  updateLabels = makeLabels(labelLayer, model);
  const R = model.radius;
  persp.position.set(-R * 0.9, R * 1.05, R * 1.5);
  iso.position.set(-R * 2, R * 1.63, R * 2); // true isometric: 45 degrees round, 30 degrees down
  iso.zoom = 1; iso.far = R * 10; fitIso(R);
  controls.target.set(0, 0, 0);
  controls.minDistance = 30; controls.maxDistance = R * 6;
  setTheme(theme);
  window.townModel = model;
  const stats = `${model.buildings.length.toLocaleString()} buildings · ${model.source === 'watabou' ? 'Watabou layout' : 'procedural layout'}`;
  document.getElementById('title').textContent = model.name;
  document.getElementById('sub').textContent = stats;
}

function setTheme(name) {
  theme = name;
  const t = town.setTheme(name);
  applyLights(t);
  if (pixel) scene.fog = null; // the iso camera sits far back; fog would grey it out
  renderer.toneMappingExposure = t.exposure;
  document.body.dataset.theme = name;
  document.getElementById('theme').textContent = name === 'day' ? 'Night' : 'Day';
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  persp.aspect = w / h; persp.updateProjectionMatrix();
  const a = w / h;
  Object.assign(iso, { left: -isoHalf * a, right: isoHalf * a, top: isoHalf, bottom: -isoHalf });
  iso.updateProjectionMatrix();
  pixelPass.setSize(Math.ceil(w / pixelSize), Math.ceil(h / pixelSize));
}
const pixelPass = new PixelPass();
addEventListener('resize', resize);
resize();

function frame() {
  controls.update();
  if (pixel) pixelPass.render(renderer, scene, camera);
  else renderer.render(scene, camera);
  updateLabels(camera, innerWidth, innerHeight);
}

function setPixel(on) {
  pixel = on;
  const next = on ? iso : persp;
  if (next !== camera) { camera = next; controls.object = camera; controls.update(); }
  document.body.dataset.pixel = on ? '1' : '';
  document.getElementById('pixel').textContent = on ? 'Smooth' : 'Pixel art';
  if (town) setTheme(theme);
}
renderer.setAnimationLoop(frame);
window.renderOnce = frame; // for screenshots with the loop stopped
window.stopLoop = () => renderer.setAnimationLoop(null);

// --- Inputs: ?model=<TownModel.json>, ?watabou=<export.json>, or FMG's Watabou params, or the sample.
async function boot() {
  const q = new URLSearchParams(location.search);
  if (q.get('model')) return show(await (await fetch(q.get('model'))).json());
  if (q.get('watabou')) return show(fromWatabou(await (await fetch(q.get('watabou'))).json(), { name: q.get('name'), seed: q.get('seed'), flipY: q.get('flipY') === '1' }));
  const src = q.get('seed') || q.get('name') ? q : new URLSearchParams(SAMPLE);
  show(generateTown(burgParams(src)));
}
boot().then(() => { setPixel(pixel); document.body.dataset.ready = '1'; });
document.getElementById('pixel').onclick = () => setPixel(!pixel);

document.getElementById('theme').onclick = () => setTheme(theme === 'day' ? 'night' : 'day');
document.getElementById('export').onclick = () => download(`${slug(window.townModel.name)}.town.json`, JSON.stringify(window.townModel));
document.getElementById('glb').onclick = async () => {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  new GLTFExporter().parse(town.root, buf => download(`${slug(window.townModel.name)}.glb`, new Blob([buf])), e => console.error(e), { binary: true });
};
document.getElementById('file').onchange = e => e.target.files[0] && loadFile(e.target.files[0]);
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadFile(f); });

async function loadFile(file) {
  const json = JSON.parse(await file.text());
  if (json.version && json.buildings) return show(json);
  const name = file.name.replace(/\.json$/i, '');
  show(fromWatabou(json, { name, seed: name, flipY: document.getElementById('flip').checked }));
}

function download(name, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
function dispose(o) { o.traverse(c => { c.geometry?.dispose(); [].concat(c.material || []).forEach(m => m.dispose()); }); }
