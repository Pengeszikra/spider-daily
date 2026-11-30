// The game's storage on Devvit's Redis.
import { redis } from '@devvit/web/server';
import type { Kv } from './game';

export const kv: Kv = {
  get: (key) => redis.get(key),
  set: async (key, value) => {
    await redis.set(key, value);
  },
  hGet: (key, field) => redis.hGet(key, field),
  hSet: async (key, field, value) => {
    await redis.hSet(key, { [field]: value });
  },
  zScore: (key, member) => redis.zScore(key, member),
  zAdd: async (key, member, score) => {
    await redis.zAdd(key, { member, score });
  },
  zIncrBy: (key, member, by) => redis.zIncrBy(key, member, by),
  zTop: (key, count) => redis.zRange(key, 0, count - 1, { by: 'rank', reverse: true }),
};
