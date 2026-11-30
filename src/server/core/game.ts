// The daily game on the server: today's challenge, each player's build, the submitted builds and the votes.
// Storage goes through a small interface (Kv), so the same code runs on Devvit's Redis and in the local dev server.
//
// Keys, per day:
//   build:{day}          hash  user -> build JSON (saved as you go)
//   snap:{day}           hash  user -> the submitted build JSON (what the gallery shows)
//   rank:{day}           zset  user -> votes (a user is in it once they submitted)
//   voted:{day}:{user}   hash  author -> "1" (whom this user voted for)
//   post:{postId}        the day a post belongs to

import { challengeOf, cleanBuild, dayOf, type Build, type Challenge } from '../../shared/daily';

export type Kv = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, field: string, value: string): Promise<void>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  zIncrBy(key: string, member: string, by: number): Promise<number>;
  /** the members with the highest scores, highest first */
  zTop(key: string, count: number): Promise<{ member: string; score: number }[]>;
};

export type InitResponse = {
  type: 'init';
  challenge: Challenge;
  build: Build;
  submitted: boolean;
  username: string | null;
  builders: number;
  /** the build with the most votes so far (the feed card shows it) */
  top: { user: string; parts: Build['parts']; shapes: Build['shapes']; votes: number } | null;
};

export type GalleryEntry = { user: string; parts: Build['parts']; shapes: Build['shapes']; votes: number; mine: boolean; voted: boolean };

export const today = (): number => dayOf(Date.now());

/** The day of a post (set when the post was made); a post made before that was kept: today. */
export const dayOfPost = async (kv: Kv, postId: string | undefined): Promise<number> => {
  if (postId) {
    const d = await kv.get(`post:${postId}`);
    if (d !== undefined && /^-?\d+$/.test(d)) return Number(d);
  }
  return today();
};

const parse = (s: string | undefined): unknown => {
  try {
    return s ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
};

export const init = async (kv: Kv, day: number, user: string | null): Promise<InitResponse> => {
  const challenge = challengeOf(day);
  const raw = user ? ((await kv.hGet(`build:${day}`, user)) ?? (await kv.hGet(`snap:${day}`, user))) : undefined;
  const build = cleanBuild(parse(raw) ?? { parts: [] }).build;
  const submitted = user ? (await kv.zScore(`rank:${day}`, user)) !== undefined : false;
  const ranked = await kv.zTop(`rank:${day}`, 1000);
  const best = ranked[0];
  const topBuild = best ? cleanBuild(parse(await kv.hGet(`snap:${day}`, best.member))).build : null;
  const top = best && topBuild ? { user: best.member, parts: topBuild.parts, shapes: topBuild.shapes, votes: best.score } : null;
  return { type: 'init', challenge, build, submitted, username: user, builders: ranked.length, top };
};

export const save = async (kv: Kv, day: number, user: string, raw: unknown): Promise<{ parts: number; dropped: string[] }> => {
  const { build, dropped } = cleanBuild(raw);
  await kv.hSet(`build:${day}`, user, JSON.stringify(build));
  return { parts: build.parts.length, dropped };
};

export const submit = async (kv: Kv, day: number, user: string, raw: unknown): Promise<{ parts: number; votes: number }> => {
  const { build } = cleanBuild(raw);
  if (!build.parts.length && !build.shapes.length) throw new Error('An empty build cannot be submitted');
  const json = JSON.stringify(build);
  await kv.hSet(`build:${day}`, user, json);
  await kv.hSet(`snap:${day}`, user, json);
  let votes = await kv.zScore(`rank:${day}`, user);
  if (votes === undefined) {
    await kv.zAdd(`rank:${day}`, user, 0);
    votes = 0;
  }
  return { parts: build.parts.length, votes };
};

export const gallery = async (kv: Kv, day: number, user: string | null, count = 60): Promise<GalleryEntry[]> => {
  const top = await kv.zTop(`rank:${day}`, count);
  const out: GalleryEntry[] = [];
  for (const { member, score } of top) {
    const build = cleanBuild(parse(await kv.hGet(`snap:${day}`, member))).build;
    const voted = user ? (await kv.hGet(`voted:${day}:${user}`, member)) !== undefined : false;
    out.push({ user: member, parts: build.parts, shapes: build.shapes, votes: score, mine: member === user, voted });
  }
  return out;
};

export const vote = async (kv: Kv, day: number, user: string, author: string): Promise<{ votes: number }> => {
  if (author === user) throw new Error('You cannot vote for your own build');
  if ((await kv.zScore(`rank:${day}`, author)) === undefined) throw new Error('That build is not in the gallery');
  if ((await kv.hGet(`voted:${day}:${user}`, author)) !== undefined) throw new Error('You already voted for this build');
  await kv.hSet(`voted:${day}:${user}`, author, '1');
  return { votes: await kv.zIncrBy(`rank:${day}`, author, 1) };
};

/** The title of a day's post. */
export const postTitle = (day: number): string => {
  const c = challengeOf(day);
  return `Spider Daily #${day + 1}: ${c.title}`;
};
