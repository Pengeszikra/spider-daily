// The daily challenge and the build format, shared by the client (the editor) and the server (storage, checks).
//
// A build is a list of parts. Each part fills one cell of the build grid: a shape, its cell, a quarter turn about the
// vertical axis and a colour of the day's palette. One part per cell, so two parts can never overlap (no faces fighting).

export const SHAPES = ['cube', 'slab', 'wedge', 'gable', 'pyramid', 'cylinder', 'post'] as const;
export type Shape = (typeof SHAPES)[number];

/** A part: [shape index, x, y, z, quarter turns 0–3, colour index]. Compact, so a whole build is a few kB of JSON. */
export type Part = [number, number, number, number, number, number];

export type Build = {
  v: 1;
  parts: Part[];
};

/** The build area: x and z from -HALF to HALF - 1, y from 0 to HEIGHT - 1 (cells of one unit). */
export const HALF = 6;
export const HEIGHT = 12;

export type Challenge = {
  /** day number (days since 2026-12-01, UTC) */
  day: number;
  title: string;
  prompt: string;
  /** the most parts a build may have */
  budget: number;
  /** the day's colours (#rrggbb), the first is the default */
  palette: string[];
};

// The palettes: small and harmonious, so every build looks good together in the gallery.
const P = {
  coast: ['#e8e2d0', '#c84b31', '#2d4263', '#7a9e9f', '#f2c14e', '#3a3a3a', '#8cb369', '#ffffff'],
  winter: ['#f4f7fb', '#b8d8e8', '#4f7cac', '#2e3a59', '#c0392b', '#2e8b57', '#d4a017', '#6b4f3a'],
  forest: ['#5b8c5a', '#2f5d50', '#a3b18a', '#8b5e3c', '#d9c5a0', '#e9d8a6', '#bb3e03', '#3d405b'],
  city: ['#d6d6d6', '#9a9a9a', '#4a4e69', '#22223b', '#f2e9e4', '#c9ada7', '#e76f51', '#2a9d8f'],
  space: ['#e0e1dd', '#778da9', '#415a77', '#1b263b', '#ff7b00', '#ffd166', '#06d6a0', '#ef476f'],
  candy: ['#ffcad4', '#f4acb7', '#9d8189', '#d8e2dc', '#ffe5d9', '#84a59d', '#f6bd60', '#f28482'],
};

// Thirty days, then round again. December first: the competition runs into the winter.
const DAYS: Omit<Challenge, 'day'>[] = [
  { title: 'Snowman', prompt: 'Build a snowman: three snowballs, a hat, a carrot nose.', budget: 40, palette: P.winter },
  { title: 'Lighthouse', prompt: 'A lighthouse on its rock, with a lamp room at the top.', budget: 60, palette: P.coast },
  { title: 'Tiny house', prompt: 'A tiny house with a roof, a door and a chimney.', budget: 50, palette: P.forest },
  { title: 'Rocket', prompt: 'A rocket on its launch pad, ready to go.', budget: 50, palette: P.space },
  { title: 'Christmas tree', prompt: 'A Christmas tree with a star on top and presents below.', budget: 60, palette: P.winter },
  { title: 'Bridge', prompt: 'A bridge over a little river.', budget: 70, palette: P.city },
  { title: 'Spider', prompt: 'A spider: eight legs, of course.', budget: 50, palette: P.forest },
  { title: 'Windmill', prompt: 'A windmill with four sails.', budget: 60, palette: P.coast },
  { title: 'Robot', prompt: 'A friendly robot.', budget: 50, palette: P.space },
  { title: 'Castle tower', prompt: 'A castle tower with battlements.', budget: 80, palette: P.city },
  { title: 'Boat', prompt: 'A boat — sail, steam or rowing, your choice.', budget: 50, palette: P.coast },
  { title: 'Sled', prompt: 'A sled, loaded with gifts.', budget: 40, palette: P.winter },
  { title: 'Mushroom house', prompt: 'A house inside a mushroom.', budget: 60, palette: P.forest },
  { title: 'Space station', prompt: 'A small space station module with solar panels.', budget: 70, palette: P.space },
  { title: 'Cake', prompt: 'A birthday cake with candles.', budget: 50, palette: P.candy },
  { title: 'Train', prompt: 'A locomotive (wagons if the budget lets you).', budget: 70, palette: P.city },
  { title: 'Penguin', prompt: 'A penguin on an ice floe.', budget: 40, palette: P.winter },
  { title: 'Tree house', prompt: 'A tree house with a ladder.', budget: 70, palette: P.forest },
  { title: 'Lander', prompt: 'A lander touching down on the Moon.', budget: 60, palette: P.space },
  { title: 'Ice cream', prompt: 'An ice cream: cone, scoops, toppings.', budget: 40, palette: P.candy },
  { title: 'Fountain', prompt: 'A town square fountain.', budget: 60, palette: P.city },
  { title: 'Fireplace', prompt: 'A fireplace with stockings hung.', budget: 50, palette: P.winter },
  { title: 'Owl', prompt: 'An owl on a branch.', budget: 40, palette: P.forest },
  { title: 'Satellite', prompt: 'A satellite with an antenna dish.', budget: 50, palette: P.space },
  { title: 'Gingerbread house', prompt: 'A gingerbread house, icing on the roof.', budget: 60, palette: P.candy },
  { title: 'Skyscraper', prompt: 'The tallest skyscraper you can fit.', budget: 80, palette: P.city },
  { title: 'Reindeer', prompt: 'A reindeer, antlers and all.', budget: 50, palette: P.winter },
  { title: 'Campfire', prompt: 'A campfire with logs to sit on.', budget: 40, palette: P.forest },
  { title: 'UFO', prompt: 'A flying saucer abducting a cow.', budget: 60, palette: P.space },
  { title: 'Carousel', prompt: 'A carousel with a striped roof.', budget: 70, palette: P.candy },
];

const DAY0 = Date.UTC(2026, 11, 1); // 2026-12-01

/** The day number of a moment (days since 2026-12-01, UTC; negative before it). */
export const dayOf = (ms: number): number => Math.floor((ms - DAY0) / 86_400_000);

export const challengeOf = (day: number): Challenge => {
  const i = ((day % DAYS.length) + DAYS.length) % DAYS.length;
  const c = DAYS[i]!;
  return { ...c, day };
};

/** The date of a day number, as YYYY-MM-DD. */
export const dateOf = (day: number): string => new Date(DAY0 + day * 86_400_000).toISOString().slice(0, 10);

/**
 * A build as the server keeps it: checked part by part, so a stored build always opens. Returns the clean build and the
 * reasons anything was dropped (a client that played by the rules sees none).
 */
export const cleanBuild = (raw: unknown, c: Challenge): { build: Build; dropped: string[] } => {
  const dropped: string[] = [];
  const parts: Part[] = [];
  const seen = new Set<string>();
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { parts?: unknown }).parts) ? (raw as { parts: unknown[] }).parts : [];
  for (const p of list) {
    if (parts.length >= c.budget) {
      dropped.push('over the budget');
      break;
    }
    if (!Array.isArray(p) || p.length !== 6 || !p.every((n) => Number.isInteger(n))) {
      dropped.push('not a part');
      continue;
    }
    const [s, x, y, z, r, k] = p as number[];
    if (s! < 0 || s! >= SHAPES.length || r! < 0 || r! > 3 || k! < 0 || k! >= c.palette.length) {
      dropped.push('unknown shape, turn or colour');
      continue;
    }
    if (x! < -HALF || x! >= HALF || z! < -HALF || z! >= HALF || y! < 0 || y! >= HEIGHT) {
      dropped.push('outside the build area');
      continue;
    }
    const key = `${x},${y},${z}`;
    if (seen.has(key)) {
      dropped.push('two parts in one cell');
      continue;
    }
    seen.add(key);
    parts.push([s!, x!, y!, z!, r!, k!]);
  }
  return { build: { v: 1, parts }, dropped };
};
