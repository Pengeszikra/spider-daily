import { Hono } from 'hono';
import { ensureTodaysPost } from '../core/post';

export const scheduler = new Hono();

// every day just after midnight UTC: the day's post (once)
scheduler.post('/daily-post', async (c) => {
  try {
    const post = await ensureTodaysPost();
    console.log(post.made ? `daily post ${post.id} made in r/${post.subreddit}` : `daily post ${post.id} was there already`);
    return c.json({ status: 'ok' }, 200);
  } catch (error) {
    console.error(`daily post failed: ${error}`);
    return c.json({ status: 'error' }, 500);
  }
});
