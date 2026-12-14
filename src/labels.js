// Floating HTML labels and POI icons, projected from 3D each frame.

import * as THREE from 'three';
import { PALETTE } from './render.js';

const ICONS = {
  market: '<path d="M4 9h16l-1.5-4h-13zM5 9v10h14V9M9 19v-5h6v5"/>',
  temple: '<path d="M12 2v4M10 4h4M6 21V11l6-4 6 4v10M10 21v-5h4v5"/>',
  castle: '<path d="M4 21V8h3v2h2V8h2v2h2V8h2v2h2V8h3v13zM10 21v-4h4v4"/>',
  port: '<path d="M12 4a2 2 0 1 0 0 .01M12 6v14M8 10h8M5 14c0 4 3 6 7 6s7-2 7-6"/>',
  gate: '<path d="M4 21V6l8-3 8 3v15M8 21v-7a4 4 0 0 1 8 0v7"/>',
  bridge: '<path d="M2 16h20M4 16c2-5 14-5 16 0M7 16v3M17 16v3"/>',
};
const ICON_COLOR = { market: '#e9a03b', temple: '#f08a24', castle: '#5c7cba', port: '#2a9d8f', gate: '#9c5c8f', bridge: '#3f8fb0' };

export function makeLabels(container, model) {
  container.replaceChildren();
  const items = [];
  const v = p => new THREE.Vector3(p[0], 0, -p[1]);

  for (const d of model.districts) {
    const el = document.createElement('div');
    el.className = 'label district';
    const c = d.id < 0 ? '#888' : PALETTE.roofs[d.id % PALETTE.roofs.length];
    el.style.setProperty('--c', c);
    el.textContent = d.name;
    if (d.workingName) el.title = 'Working name: the procedural generator does not name wards';
    container.append(el);
    items.push({ el, pos: v(d.center).setY(26), kind: 'district' });
  }
  for (const p of model.pois) {
    const el = document.createElement('div');
    el.className = `label poi poi-${p.kind}`;
    el.style.setProperty('--c', ICON_COLOR[p.kind] || '#444');
    el.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[p.kind] || ''}</svg><span>${escape(p.label)}</span>`;
    container.append(el);
    items.push({ el, pos: v(p.pos).setY(p.kind === 'castle' ? 46 : p.kind === 'temple' ? 38 : 18), kind: 'poi' });
  }

  const tmp = new THREE.Vector3();
  return function update(camera, width, height) {
    const camDist = camera.position.length();
    for (const it of items) {
      tmp.copy(it.pos).project(camera);
      const hidden = tmp.z > 1 || tmp.z < -1 || (it.kind === 'poi' && it.el.classList.contains('poi-gate') && camDist > model.radius * 3.2);
      it.el.style.display = hidden ? 'none' : '';
      if (hidden) continue;
      const x = (tmp.x * 0.5 + 0.5) * width, y = (-tmp.y * 0.5 + 0.5) * height;
      it.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      it.el.style.zIndex = String(Math.round((1 - tmp.z) * 100000));
    }
  };
}

const escape = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
