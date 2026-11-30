// Spider Daily: the editor (the expanded view of the post).
//
// One clean build per day: parts snap to the grid cells, one part per cell, faces against a covering neighbour are left
// out (model.js). Drawn by 3Draft with WebGPU, else WebGL2. Touch first: a tap acts, a drag looks around, two fingers zoom
// and pan. The build is saved as you go; Submit puts it in today's gallery, where everyone votes.

import { createGpu, createGl, makeCamera, merge, orbit, pick, renderView } from './engine.js';
import { SHAPES, cleanBuild } from '../shared/daily.ts';
import { SHAPE_DEFS, bare, buildMesh, cellFor, cellLines, groundMesh, inArea, occupancy, cellKey, partFor, toScene } from './model.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;

// ---- state

let challenge = null;
let parts = [];
let submitted = false;
let mode = 'build';
let shape = 0;
let color = 0;
let rot = 0;
const undo = [];
const redo = [];
const view = { yaw: -35 * DEG, pitch: 32 * DEG, radius: 7.5, center: [0, 2, 0] };
const VIEW0 = { ...view, center: [...view.center] };

const ground = groundMesh();
let built = { mesh: { positions: [], faces: [] }, meta: [] };
let scene = ground;
let hover = null; // { x, y } in CSS pixels of the canvas, the pointer's place (a mouse)
let gpu = null;
let size = 300;

// ---- server

const api = async (path, body) => {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? `HTTP ${res.status}`);
  return data;
};

let saveTimer = 0;
const save = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api('save', { build: { v: 1, parts } }).catch((e) => toast(`Not saved: ${e.message}`)), 700);
};

// ---- the toast

let toastTimer = 0;
const toast = (text) => {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2200);
};

// ---- editing

const change = (next, why) => {
  undo.push(JSON.stringify(parts));
  if (undo.length > 200) undo.shift();
  redo.length = 0;
  parts = next;
  rebuild();
  save();
  if (why) toast(why);
};

const rebuild = () => {
  built = buildMesh(parts, challenge.palette);
  scene = merge(ground, built.mesh);
  $('count').textContent = String(parts.length);
  $('count').parentElement.classList.toggle('full', parts.length >= challenge.budget);
  $('undo').disabled = undo.length === 0;
  $('redo').disabled = redo.length === 0;
  draw();
};

const fit = () => ({ center: view.center, radius: view.radius });
const spec = () => orbit({ yaw: view.yaw, pitch: view.pitch });
const camera = () => makeCamera(spec(), scene, size, fit());

const hitAt = (x, y) => pick(scene, camera(), x, y);

/** What a tap at (x, y) does, in the current mode. */
const act = (x, y) => {
  const hit = hitAt(x, y);
  if (mode === 'build') {
    const cell = cellFor(hit, built.meta, parts, ground.faces.length);
    if (!cell) return;
    if (!inArea(...cell)) return toast('That is outside the build area');
    if (occupancy(parts).has(cellKey(...cell))) return;
    if (parts.length >= challenge.budget) return toast(`Today's budget is ${challenge.budget} parts`);
    change([...parts, [shape, cell[0], cell[1], cell[2], rot, color]]);
    return;
  }
  const i = partFor(hit, built.meta, ground.faces.length);
  if (i < 0) return;
  const next = parts.map((p) => [...p]);
  if (mode === 'paint') {
    if (next[i][5] === color) return;
    next[i][5] = color;
  } else if (mode === 'turn') next[i][4] = (next[i][4] + 1) % 4;
  else if (mode === 'erase') next.splice(i, 1);
  change(next);
};

const doUndo = () => {
  if (!undo.length) return;
  redo.push(JSON.stringify(parts));
  parts = JSON.parse(undo.pop());
  rebuild();
  save();
};
const doRedo = () => {
  if (!redo.length) return;
  undo.push(JSON.stringify(parts));
  parts = JSON.parse(redo.pop());
  rebuild();
  save();
};

// ---- drawing

const marks = () => {
  if (!hover) return [];
  const hit = hitAt(hover.x, hover.y);
  if (mode === 'build') {
    const cell = cellFor(hit, built.meta, parts, ground.faces.length);
    if (!cell || !inArea(...cell) || occupancy(parts).has(cellKey(...cell))) return [];
    return [{ lines: cellLines(cell), color: '#5cc8da', width: 2 }];
  }
  const i = partFor(hit, built.meta, ground.faces.length);
  if (i < 0) return [];
  const p = parts[i];
  const c = mode === 'erase' ? '#ff6b6b' : mode === 'paint' ? challenge.palette[color] : '#f2c14e';
  return [{ lines: cellLines([p[1], p[2], p[3]]), color: c, width: 2 }];
};

let queued = false;
const draw = () => {
  if (queued || !gpu) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    gpu.render(scene, spec(), {
      size,
      dpr: Math.min(2, window.devicePixelRatio || 1),
      fit: fit(),
      background: [0.08, 0.09, 0.11],
      parts: [ground, built.mesh],
      edges: { crease: 35 },
      studio: true,
      marks: marks(),
    });
  });
};

const resize = () => {
  const st = $('stage').getBoundingClientRect();
  size = Math.max(160, Math.floor(Math.min(st.width, st.height)));
  // the engine sizes the drawing buffer (size x dpr); the CSS size stays `size`
  $('view').style.width = $('view').style.height = `${size}px`;
  draw();
};

// ---- input: a tap acts, a drag turns the view, two fingers zoom and pan

const pointers = new Map();
let gesture = null;

const local = (e) => {
  const r = $('view').getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

const onDown = (e) => {
  $('view').setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, local(e));
  if (pointers.size === 1) gesture = { kind: 'tap', start: local(e), yaw: view.yaw, pitch: view.pitch, button: e.button };
  else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gesture = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, radius: view.radius, center: [...view.center] };
  }
  $('hint').style.opacity = '0';
};

const onMove = (e) => {
  const p = local(e);
  if (e.pointerType === 'mouse') {
    hover = p;
    if (!pointers.size) return draw();
  }
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, p);
  if (gesture?.kind === 'tap' || gesture?.kind === 'turn') {
    const dx = p.x - gesture.start.x;
    const dy = p.y - gesture.start.y;
    if (gesture.kind === 'tap' && Math.hypot(dx, dy) < 6) return;
    gesture.kind = 'turn';
    view.yaw = gesture.yaw - dx * 0.008;
    view.pitch = Math.min(85 * DEG, Math.max(5 * DEG, gesture.pitch + dy * 0.008));
    draw();
  } else if (gesture?.kind === 'pinch' && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    view.radius = Math.min(20, Math.max(2.5, gesture.radius * (gesture.dist / Math.max(d, 1))));
    // pan: the midpoint's move, across the ground, in the camera's frame
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const k = (view.radius * 2) / size;
    const sx = (mid.x - gesture.mid.x) * k;
    const sy = (mid.y - gesture.mid.y) * k;
    // the camera's right is (cos yaw, 0, sin yaw) (orbit()): the scene follows the fingers
    const right = [Math.cos(view.yaw), 0, Math.sin(view.yaw)];
    view.center = [gesture.center[0] - sx * right[0], Math.min(10, Math.max(0, gesture.center[1] + sy)), gesture.center[2] - sx * right[2]];
    draw();
  }
};

const onUp = (e) => {
  const was = gesture;
  pointers.delete(e.pointerId);
  if (pointers.size === 0) {
    if (was?.kind === 'tap' && was.button === 0) act(was.start.x, was.start.y);
    gesture = null;
    draw();
  } else gesture = { kind: 'done' };
};

const onWheel = (e) => {
  e.preventDefault();
  view.radius = Math.min(20, Math.max(2.5, view.radius * Math.exp(e.deltaY * 0.0015)));
  draw();
};

// ---- the toolbar

const setMode = (m) => {
  mode = m;
  for (const b of $('modes').children) b.classList.toggle('on', b.dataset.mode === m);
  $('shapes').style.display = m === 'build' ? '' : 'none';
  draw();
};

const setShape = (i) => {
  shape = i;
  [...$('shapes').children].forEach((b, j) => b.classList.toggle('on', i === j));
  if (mode !== 'build') setMode('build');
};

const setColor = (i) => {
  color = i;
  [...$('colors').children].forEach((b, j) => b.classList.toggle('on', i === j));
};

const setRot = (r) => {
  rot = ((r % 4) + 4) % 4;
  $('rot').textContent = `${rot * 90}°`;
  shapeIcons();
};

/** The shape buttons show the shape itself, drawn by 3Draft (SVG), turned as the next part will be. */
const shapeIcons = () => {
  const box = $('shapes');
  const first = !box.children.length;
  SHAPES.forEach((name, i) => {
    const mesh = buildMesh([[i, 0, 0, 0, rot, color]], challenge?.palette ?? ['#c8c8c8']).mesh;
    // (the ground cull removes the bottom: draw it a hair above the ground for the icon)
    const svg = bare(renderView(mesh, orbit({ yaw: -35 * DEG, pitch: 28 * DEG }), { size: 34, points: false, background: 'transparent', stroke: '#14161b', fit: { center: [0.5, 0.5, 0.5], radius: 0.95 } }));
    const b = first ? document.createElement('button') : box.children[i];
    b.innerHTML = svg;
    b.title = `${SHAPE_DEFS[name].label} (${i + 1})`;
    if (first) {
      b.type = 'button';
      b.addEventListener('click', () => setShape(i));
      box.appendChild(b);
    }
  });
  [...box.children].forEach((b, j) => b.classList.toggle('on', j === shape));
};

const colorButtons = () => {
  const box = $('colors');
  box.innerHTML = '';
  challenge.palette.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.background = c;
    b.title = c;
    b.addEventListener('click', () => {
      setColor(i);
      shapeIcons();
    });
    box.appendChild(b);
  });
  setColor(color);
};

// ---- the gallery

const thumb = (ps) => {
  const { mesh } = buildMesh(ps, challenge.palette);
  if (!mesh.faces.length) return '';
  return bare(renderView(merge(groundMesh(), mesh), orbit({ yaw: -35 * DEG, pitch: 30 * DEG }), { size: 300, points: false, occlude: true, background: '#101216', stroke: '#1b1e24', fit: { center: [0, 2, 0], radius: 6.5 } }));
};

const openGallery = async () => {
  $('gallery').hidden = false;
  const cards = $('cards');
  cards.innerHTML = '<p class="empty">Loading…</p>';
  try {
    const { builds } = await api('gallery');
    cards.innerHTML = '';
    if (!builds.length) cards.innerHTML = '<p class="empty">No builds yet today. Be the first: build, then Submit.</p>';
    for (const b of builds) {
      const card = document.createElement('div');
      card.className = `card${b.mine ? ' mine' : ''}`;
      card.innerHTML = `<div class="pic">${thumb(b.parts)}</div><div class="meta"><span class="who"></span><button type="button">▲ <span>${b.votes}</span></button></div>`;
      card.querySelector('.who').textContent = `u/${b.user} · ${b.parts.length} parts`;
      const vote = card.querySelector('button');
      vote.disabled = b.mine || b.voted;
      if (b.voted) vote.classList.add('on');
      vote.addEventListener('click', async () => {
        try {
          const r = await api('vote', { user: b.user });
          vote.querySelector('span').textContent = String(r.votes);
          vote.disabled = true;
          vote.classList.add('on');
        } catch (e) {
          toast(e.message);
        }
      });
      cards.appendChild(card);
    }
  } catch (e) {
    cards.innerHTML = `<p class="empty">The gallery did not load: ${e.message}</p>`;
  }
};

const submit = async () => {
  if (!parts.length) return toast('Place a few parts first');
  try {
    clearTimeout(saveTimer);
    await api('submit', { build: { v: 1, parts } });
    submitted = true;
    $('submit').textContent = 'Update';
    toast('Submitted! Vote for your favourites in the gallery');
    openGallery();
  } catch (e) {
    toast(e.message);
  }
};

// ---- keys (a keyboard, when there is one)

const onKey = (e) => {
  if (e.target instanceof HTMLInputElement) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') {
    e.preventDefault();
    return e.shiftKey ? doRedo() : doUndo();
  }
  if ((e.ctrlKey || e.metaKey) && k === 'y') return doRedo();
  if (k >= '1' && k <= String(SHAPES.length)) return setShape(Number(k) - 1);
  if (k === 'b') setMode('build');
  else if (k === 'p') setMode('paint');
  else if (k === 't') setMode('turn');
  else if (k === 'e' || k === 'delete' || k === 'backspace') setMode('erase');
  else if (k === 'r') setRot(rot + 1);
  else if (k === 'c' && e.shiftKey) copyScene();
};

/** Shift+C: the build as a 3Draft scene on the clipboard, to open in Spider Paint. */
const copyScene = async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(toScene(parts, challenge)));
    toast('Copied as a .3draft scene (open it in Spider Paint)');
  } catch {
    toast('The clipboard is not available here');
  }
};

// ---- start

const start = async () => {
  const canvas = $('view');
  try {
    if (/[?&]gl\b/.test(location.search)) throw new Error('gl asked');
    gpu = await createGpu(canvas, { onError: (m) => console.error(m) });
  } catch {
    try {
      gpu = await createGl(canvas);
    } catch (e) {
      $('hint').textContent = `3D is not available here (${e.message})`;
    }
  }
  let init;
  try {
    init = await api('init');
  } catch (e) {
    $('hint').textContent = `Could not load today's challenge: ${e.message}`;
    return;
  }
  challenge = init.challenge;
  submitted = init.submitted;
  parts = cleanBuild(init.build, challenge).build.parts;
  $('day').textContent = `#${challenge.day + 1}`;
  $('title').textContent = challenge.title;
  $('prompt').textContent = challenge.prompt;
  $('budget').textContent = String(challenge.budget);
  if (submitted) $('submit').textContent = 'Update';
  colorButtons();
  shapeIcons();
  setRot(0);

  for (const b of $('modes').children) b.addEventListener('click', () => setMode(b.dataset.mode));
  $('undo').addEventListener('click', doUndo);
  $('redo').addEventListener('click', doRedo);
  $('rotate').addEventListener('click', () => setRot(rot + 1));
  $('recenter').addEventListener('click', () => {
    Object.assign(view, { ...VIEW0, center: [...VIEW0.center] });
    draw();
  });
  $('submit').addEventListener('click', submit);
  $('gallery-open').addEventListener('click', openGallery);
  $('gallery-close').addEventListener('click', () => ($('gallery').hidden = true));
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    draw();
  });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKey);
  new ResizeObserver(resize).observe($('stage'));
  rebuild();
  resize();
};

start();
