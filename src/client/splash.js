// The feed card (inline view): today's challenge, how many have built it, the best build so far, and the button that
// opens the editor. Kept light: only 3Draft's SVG renderer, no GPU.
import { requestExpandedMode } from '@devvit/web/client';
import { renderView } from './engine/5b780bcd6a4d/svg.js';
import { orbit } from './engine/5b780bcd6a4d/camera.js';
import { merge } from './engine/5b780bcd6a4d/mesh.js';
import { dateOf } from '../shared/daily.ts';
import { SCENE_PALETTE, bare, buildMesh, groundMesh } from './model.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;

$('start').addEventListener('click', (e) => requestExpandedMode(e, 'game'));

const picture = (parts) => {
  const { mesh } = buildMesh(parts);
  return bare(renderView(merge(groundMesh(), mesh), orbit({ yaw: -35 * DEG, pitch: 30 * DEG }), {
    size: 300,
    points: false,
    occlude: true,
    palette: SCENE_PALETTE,
    background: '#101216',
    stroke: '#1b1e24',
    fit: { center: [0, 0.8, 0], radius: 9.5 },
  }));
};

// a little spider of parts, for the days nobody has built yet
const SPIDER = [
  [0, 0, 1, 0, 0, 49, 0], [1, 0, 2, 0, 0, 49, 0], [5, -1, 0, -1, 0, 24, 2], [5, 1, 0, -1, 0, 24, 2], [5, -1, 0, 1, 0, 24, 2], [5, 1, 0, 1, 0, 24, 2],
  [6, -2, 0, 0, 0, 24, 2], [6, 2, 0, 0, 0, 24, 2], [6, -2, 0, -2, 0, 24, 2], [6, 2, 0, 2, 0, 24, 2], [4, 0, 3, 0, 0, 19, 3],
];

const start = async () => {
  try {
    const res = await fetch('/api/init');
    const data = await res.json();
    const c = data.challenge;
    $('day').textContent = `Spider Daily #${c.day + 1}`;
    $('date').textContent = dateOf(c.day);
    $('title').textContent = c.title;
    $('prompt').textContent = c.prompt;
    const n = data.builders;
    $('stats').textContent = data.top
      ? `${n} build${n === 1 ? '' : 's'} today · top: u/${data.top.user} (▲ ${data.top.votes})`
      : 'Nobody has built it yet — be the first.';
    if (data.submitted) $('start').textContent = 'Open your build';
    else if (data.build.parts.length) $('start').textContent = 'Continue building';
    $('pic').innerHTML = picture(data.top?.parts ?? SPIDER);
  } catch {
    $('prompt').textContent = 'Build something small every day, out of a handful of parts.';
  }
};

start();
