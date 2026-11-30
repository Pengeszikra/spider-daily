import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import { dayOfPost, gallery, init, save, submit, vote } from '../core/game';
import { kv } from '../core/kv';

type ErrorResponse = { status: 'error'; message: string };

export const api = new Hono();

const user = async (): Promise<string | null> => (await reddit.getCurrentUsername()) ?? null;
const fail = (message: string) => ({ status: 'error', message }) satisfies ErrorResponse;

api.get('/init', async (c) => {
  try {
    const day = await dayOfPost(kv, context.postId);
    return c.json(await init(kv, day, await user()));
  } catch (e) {
    return c.json(fail(e instanceof Error ? e.message : 'init failed'), 400);
  }
});

api.post('/save', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to save your build'), 401);
  const { build } = await c.req.json<{ build?: unknown }>();
  return c.json(await save(kv, await dayOfPost(kv, context.postId), u, build));
});

api.post('/submit', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to submit your build'), 401);
  const { build } = await c.req.json<{ build?: unknown }>();
  try {
    return c.json(await submit(kv, await dayOfPost(kv, context.postId), u, build));
  } catch (e) {
    return c.json(fail(e instanceof Error ? e.message : 'submit failed'), 400);
  }
});

api.get('/gallery', async (c) => {
  const day = await dayOfPost(kv, context.postId);
  return c.json({ builds: await gallery(kv, day, await user()) });
});

api.post('/vote', async (c) => {
  const u = await user();
  if (!u) return c.json(fail('Log in to vote'), 401);
  const { user: author } = await c.req.json<{ user?: string }>();
  if (typeof author !== 'string') return c.json(fail('Whom to vote for?'), 400);
  try {
    return c.json(await vote(kv, await dayOfPost(kv, context.postId), u, author));
  } catch (e) {
    return c.json(fail(e instanceof Error ? e.message : 'vote failed'), 400);
  }
});
