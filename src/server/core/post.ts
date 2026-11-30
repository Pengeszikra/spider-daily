import { context, reddit } from '@devvit/web/server';
import { postTitle, today } from './game';
import { kv } from './kv';

/** Today's post (or the post of `day`): the feed card opens the editor. */
export const createPost = async (day = today()) => {
  const post = await reddit.submitCustomPost({ title: postTitle(day) });
  await kv.set(`post:${post.id}`, String(day));
  await kv.set(`daypost:${day}`, post.id);
  return post;
};

/** Today's post once a day (the scheduler): not again if it was made already. */
export const ensureTodaysPost = async () => {
  const day = today();
  const existing = await kv.get(`daypost:${day}`);
  if (existing) return { id: existing, made: false, subreddit: context.subredditName };
  const post = await createPost(day);
  return { id: post.id, made: true, subreddit: context.subredditName };
};
