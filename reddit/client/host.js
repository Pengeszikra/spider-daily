// Reddit's side of the program; it runs before the program's module, which reads globalThis.SPIDER_HOST.
//   the app's post   opens an empty plot with the build buttons out
//   /daily [title]   posts what is on screen as a new post, with its turntable as the feed card's picture
//   a daily post     opens that scene to look round it, without the edit and build parts
// The scene travels gzipped and base64-coded (it shrinks 5-10 x).
(() => {
  const SCENE_MAX = 2_900_000; // (one request takes 4 MB: the scene and the GIF; the server has the same two numbers)
  const GIF_MAX = 900_000;
  const b64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const through = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
  const pack = async (scene) => b64(await through(JSON.stringify(scene), new CompressionStream('gzip')));
  const unpack = async (text) => JSON.parse(new TextDecoder().decode(await through(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)), new DecompressionStream('gzip'))));
  // the card's picture: smaller until it fits; null when it cannot be drawn (the post goes without it)
  const cardGif = async (api) => {
    for (const o of [{ size: 288, frames: 72 }, { size: 224, frames: 72 }, { size: 176, frames: 60 }, { size: 144, frames: 48 }]) {
      try {
        const bytes = await api.gif({ ...o, seconds: 6 });
        if (!bytes) return null;
        const text = b64(bytes);
        if (text.length <= GIF_MAX) return text;
      } catch {
        return null;
      }
    }
    return null;
  };
  const call = async (path, body) => {
    const res = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({ status: 'error', message: `${res.status} ${res.statusText}` }));
    if (!res.ok || data.status === 'error') throw new Error(data.message ?? `${res.status}`);
    return data;
  };

  const ready = call('/api/init').then(
    async (d) => (d.mode === 'daily' ? { viewOnly: true, scene: d.scene ? await unpack(d.scene) : null } : { intro: 'build' }),
    () => ({ intro: 'build' }), // (no server: building works, only /daily does not)
  );

  let posting = false;
  globalThis.SPIDER_HOST = {
    ready,
    commands: [
      {
        names: ['daily'],
        hint: 'post what you built to the subreddit: others can look round it in 3D · /daily <title> · you answer for what you post (/legal)',
        free: true,
        run: async (arg, api) => {
          if (api.viewOnly()) return 'daily: this post only shows a model; open the Spider Daily post to build one';
          if (!api.objects()) return 'daily: nothing here yet, build something first';
          if (posting) return 'daily: already posting';
          posting = true;
          try {
            const title = String(arg ?? '').trim().slice(0, 120);
            const scene = await pack(api.scene(title || 'daily'));
            if (scene.length > SCENE_MAX) return `daily: too big to post (${(scene.length / 1e6).toFixed(1)} MB packed, at most ${SCENE_MAX / 1e6} MB)`;
            api.note('daily: drawing the card…');
            const gif = await cardGif(api);
            api.note('daily: posting…');
            const r = await call('/api/daily', { title, objects: api.objects(), scene, gif });
            setTimeout(() => globalThis.SPIDER_DEVVIT?.leave(r.url), 1200);
            return `daily: posted "${r.title}"`;
          } finally {
            posting = false;
          }
        },
      },
    ],
  };
})();
