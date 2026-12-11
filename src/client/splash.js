// The feed card (inline view): what this post is, and the button that opens it. The workbench's post shows a little
// still life drawn by 3Draft's SVG renderer (no GPU in the feed); a /daily post shows its title and author.
import { navigateTo, requestExpandedMode } from '@devvit/web/client';
import { merge, orbit, renderView } from './engine.js';
import { shapeAt, workbench } from './geom.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;

$('start').addEventListener('click', (e) => requestExpandedMode(e, 'game'));
// Spider-Diorama, the bigger sibling (a daily post's card points to it)
const DIORAMA_URL = 'https://developers.reddit.com/apps/spider-diorama';
$('diorama').addEventListener('click', () => navigateTo(DIORAMA_URL));

const PALETTE = { workbench: { color: '#2b2f36' }, white: { color: '#eeeae2' }, red: { color: '#d64541' }, blue: { color: '#3b82c4' }, yellow: { color: '#f4c430' } };
const stillLife = () => {
  const up = [0, 1, 0];
  const x = [1, 0, 0];
  const m = merge(
    workbench(),
    shapeAt('kocka', [-0.5, 0, 0.2], up, x, 'red'),
    shapeAt('oszlop', [0.35, 0, -0.3], up, x, 'white'),
    shapeAt('gomb', [0.45, 0, 0.45], up, x, 'blue'),
    shapeAt('hasab', [-0.2, 0, -0.6], up, [0.8, 0, 0.6], 'yellow'),
  );
  const svg = renderView(m, orbit({ yaw: -35 * DEG, pitch: 30 * DEG }), { size: 300, points: false, occlude: true, palette: PALETTE, background: '#101216', stroke: '#1b1e24', fit: { center: [0, 0.3, 0], radius: 1.6 } });
  // (without the panel's name and frame)
  return String(svg).replace(/<text[^>]*>[^<]*<\/text>/g, '').replace('stroke="#cfcfd4"', 'stroke="none"');
};

const start = async () => {
  try {
    $('pic').innerHTML = stillLife();
  } catch {
    /* (the card works without its picture) */
  }
  try {
    const data = await (await fetch('/api/card')).json();
    if (data.mode === 'daily') {
      $('kicker').textContent = 'Spider Daily · a model';
      $('title').textContent = data.title || 'A Spider Daily model';
      $('prompt').textContent = data.objects ? `${data.objects} piece${data.objects === 1 ? '' : 's'} on the workbench. Open it to look round it in 3D.` : 'Open it to look round it in 3D.';
      $('start').textContent = 'Look at it in 3D';
      if (data.gif) {
        // its turntable, as /daily drew it
        const img = new Image();
        img.alt = '';
        img.src = `data:image/gif;base64,${data.gif}`;
        $('pic').replaceChildren(img);
      }
      if (data.author) $('prompt').textContent = `by u/${data.author} · ${$('prompt').textContent}`;
      document.body.classList.add('daily');
      $('diorama').hidden = false;
    }
  } catch {
    /* (no server: the workbench's card) */
  }
};
start();
