// The two kinds of post, kept in Redis by post id:
//   post:<id>  = 'app'    the app's own post: its expanded view is Spider Daily with an empty plot (to build, and /daily from there)
//              = 'daily'  a model posted with /daily: its expanded view is the viewer
//   gif:<id>   = its feed card's turntable GIF (base64), when the client could draw one
//   scene:<id> = the daily post's scene (a 3Draft scene file, gzipped and base64-coded by the client), meta:<id> its title,
//                author and object count (JSON)
import { context, reddit, redis } from '@devvit/web/server';

export type Kind = 'app' | 'daily';
export type Meta = { title: string; author: string; objects: number; at: number };

export const kindOf = async (postId: string | undefined): Promise<Kind | null> =>
  postId ? ((await redis.get(`post:${postId}`)) as Kind | null) ?? null : null;

/** The app's post: the door to the builder. */
export const createAppPost = async () => {
  const post = await reddit.submitCustomPost({ title: 'Spider Daily: build a little town in 3D' });
  await redis.set(`post:${post.id}`, 'app');
  return post;
};

/** A daily post: one model, shown in the viewer. */
export const createDailyPost = async (meta: Meta, scene: string, gif: string | null = null) => {
  const post = await reddit.submitCustomPost({ title: meta.title });
  await redis.set(`post:${post.id}`, 'daily');
  await redis.set(`scene:${post.id}`, scene);
  await redis.set(`meta:${post.id}`, JSON.stringify(meta));
  if (gif) await redis.set(`gif:${post.id}`, gif);
  return { post, url: `https://reddit.com/r/${context.subredditName}/comments/${post.id}` };
};

export const dailyOf = async (postId: string) => {
  const [scene, meta] = await Promise.all([redis.get(`scene:${postId}`), redis.get(`meta:${postId}`)]);
  return { scene: scene ?? null, meta: meta ? (JSON.parse(meta) as Meta) : null };
};

export const cardOf = async (postId: string) => {
  const [meta, gif] = await Promise.all([redis.get(`meta:${postId}`), redis.get(`gif:${postId}`)]);
  return { meta: meta ? (JSON.parse(meta) as Meta) : null, gif: gif ?? null };
};

// everything kept for a post (when it is deleted)
export const forgetPost = async (postId: string): Promise<void> => {
  await redis.del(`post:${postId}`, `scene:${postId}`, `meta:${postId}`, `gif:${postId}`);
};
