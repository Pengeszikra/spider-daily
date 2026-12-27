// The feed card (inline): the app's post opens the builder, a daily post opens its scene to look round. No 3D here.
import { requestExpandedMode } from '@devvit/web/client';

const $ = (id) => document.getElementById(id);
const json = async (path) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
$('start').addEventListener('click', (e) => requestExpandedMode(e, 'game'));
json('./version.json').then((v) => ($('ver').textContent = v.shown), () => {});
json('/api/card').then((d) => {
  if (d.mode !== 'daily') return;
  document.body.classList.add('daily');
  if (d.gif) $('pic').src = `data:image/gif;base64,${d.gif}`;
  else $('pic').hidden = true;
  $('kicker').textContent = 'Spider Daily · built by a redditor';
  $('title').textContent = d.title || 'A little world';
  $('text').textContent = `${d.objects ?? '?'} pieces · look round it in 3D`;
  $('start').textContent = 'View in 3D';
}, () => {}); // (the words above stay)
