import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createAppPost, forgetPost } from '../core/posts';

export const triggers = new Hono();

// installed in a subreddit: the app's post right away
triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    const post = await createAppPost();
    return c.json<TriggerResponse>({ status: 'success', message: `Spider Daily post ${post.id} in r/${context.subredditName} (trigger: ${input.type})` }, 200);
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create the post' }, 400);
  }
});

// a post deleted (by its author, a moderator or Reddit): its scene, title and author go from Redis too
triggers.post('/on-post-delete', async (c) => {
  const input = await c.req.json<{ postId?: string; post?: { id?: string } }>();
  const id = input.postId ?? input.post?.id;
  if (id) await forgetPost(id);
  return c.json<TriggerResponse>({ status: 'success', message: id ? `forgot ${id}` : 'no post id' }, 200);
});
