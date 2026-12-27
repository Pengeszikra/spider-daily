import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import { cardOf, createDailyPost, dailyOf, kindOf } from '../core/posts';

export const api = new Hono();

const fail = (message: string) => ({ status: 'error' as const, message });
const user = async (): Promise<string | null> => (await reddit.getCurrentUsername()) ?? null;
// Reddit takes at most 4 MB in one request: the packed scene (gzip + base64) and the card's GIF share it (host.js knows the
// same two numbers). A bigger scene is refused, not cut
const MAX_SCENE = 2_900_000;
// the card's turntable GIF, base64 (the client makes it smaller until it fits); a GIF89a / GIF87a begins R0lGOD
const MAX_GIF = 900_000;
const gifOk = (g: unknown): g is string => typeof g === 'string' && g.length <= MAX_GIF && /^R0lGOD[dl]h[A-Za-z0-9+/=]*$/.test(g);

// what this post is: the app (the builder) or a daily post (its scene, for the viewer)
api.get('/init', async (c) => {
  const postId = context.postId;
  const kind = await kindOf(postId);
  if (kind === 'daily' && postId) {
    const { scene, meta } = await dailyOf(postId);
    return c.json({ status: 'ok', mode: 'daily', scene, title: meta?.title ?? '', author: meta?.author ?? null, objects: meta?.objects ?? null });
  }
  return c.json({ status: 'ok', mode: 'app', user: await user() });
});

// the feed card of this post: what it is, and for a daily post its title, author and turntable GIF (no scene: the card is light)
api.get('/card', async (c) => {
  const postId = context.postId;
  const kind = await kindOf(postId);
  if (kind === 'daily' && postId) {
    const { meta, gif } = await cardOf(postId);
    return c.json({ status: 'ok', mode: 'daily', title: meta?.title ?? '', author: meta?.author ?? null, objects: meta?.objects ?? null, gif });
  }
  return c.json({ status: 'ok', mode: 'app' });
});

// /daily: the model on screen becomes a new post
api.post('/daily', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to post your model'), 401);
  const body = await c.req.json<{ title?: unknown; scene?: unknown; objects?: unknown; gif?: unknown }>().catch(() => ({}) as Record<string, unknown>);
  if (typeof body.scene !== 'string' || !body.scene) return c.json(fail('No scene to post'), 400);
  if (body.scene.length > MAX_SCENE) return c.json(fail(`The model is too big to post (${Math.round(body.scene.length / 1e6)} MB packed, at most ${MAX_SCENE / 1e6} MB)`), 413);
  const name = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : 'A Spider Daily model';
  const objects = typeof body.objects === 'number' && Number.isFinite(body.objects) ? Math.max(0, Math.round(body.objects)) : 0;
  try {
    const title = `${name} · by u/${u}`;
    const { post, url } = await createDailyPost({ title, author: u, objects, at: Date.now() }, body.scene, gifOk(body.gif) ? body.gif : null);
    return c.json({ status: 'ok', id: post.id, title, url });
  } catch (e) {
    console.error(`daily post failed: ${e}`);
    return c.json(fail(e instanceof Error ? e.message : 'posting failed'), 500);
  }
});
