// The daily challenge and the build format, shared by the client (the editor) and the server (storage, checks).
//
// A build is a list of parts. Each part fills one cell of the build grid: a shape, its cell, a quarter turn about the
// vertical axis, a colour of the 8 x 8 palette and a material. One part per cell, so two parts can never overlap (no faces
// fighting).

export const SHAPES = ['cube', 'slab', 'wedge', 'gable', 'pyramid', 'cylinder', 'post'] as const;
export type Shape = (typeof SHAPES)[number];

/** What a part is made of. Glass lets the light (and the eye) through, metal mirrors the sky, glow shines in the night. */
export const MATERIALS = ['matte', 'glass', 'metal', 'glow'] as const;

/** A part: [shape index, x, y, z, quarter turns 0–3, colour index 0–63, material index]. Compact JSON. */
export type Part = [number, number, number, number, number, number, number];

export type Build = {
  v: 2;
  parts: Part[];
};

/**
 * The palette: 8 x 8 colours, a column per hue family (greys, red, orange, yellow, green, teal, blue, violet), light to
 * dark down the column. Colour index = row * 8 + column.
 */
const hsl = (h: number, s: number, l: number): string => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};
const HUES: [number, number][] = [[0, 0], [4, 0.72], [28, 0.8], [48, 0.85], [110, 0.45], [175, 0.5], [215, 0.6], [275, 0.45]];
export const PALETTE: string[] = Array.from({ length: 64 }, (_, i) => {
  const row = Math.floor(i / 8);
  const [h, s] = HUES[i % 8]!;
  const l = s === 0 ? 0.96 - row * 0.125 : 0.86 - row * 0.095;
  return hsl(h, s, l);
});
/** The colour a new build starts with (a light grey). */
export const DEFAULT_COLOR = 8;

/** The most parts a build may have: every cell of the area (no budget, the grid is the limit). */
export const MAX_PARTS = 12 * 12 * 12;

/** The build area: x and z from -HALF to HALF - 1, y from 0 to HEIGHT - 1 (cells of one unit). */
export const HALF = 6;
export const HEIGHT = 12;

export type Challenge = {
  /** day number (days since 2026-12-01, UTC) */
  day: number;
  title: string;
  prompt: string;
};

// Thirty days, then round again. December first: the competition runs into the winter.
const DAYS: Omit<Challenge, 'day'>[] = [
  { title: 'Snowman', prompt: 'Build a snowman: three snowballs, a hat, a carrot nose.' },
  { title: 'Lighthouse', prompt: 'A lighthouse on its rock, with a lamp room at the top.' },
  { title: 'Tiny house', prompt: 'A tiny house with a roof, a door and a chimney.' },
  { title: 'Rocket', prompt: 'A rocket on its launch pad, ready to go.' },
  { title: 'Christmas tree', prompt: 'A Christmas tree with a star on top and presents below.' },
  { title: 'Bridge', prompt: 'A bridge over a little river.' },
  { title: 'Spider', prompt: 'A spider: eight legs, of course.' },
  { title: 'Windmill', prompt: 'A windmill with four sails.' },
  { title: 'Robot', prompt: 'A friendly robot.' },
  { title: 'Castle tower', prompt: 'A castle tower with battlements.' },
  { title: 'Boat', prompt: 'A boat — sail, steam or rowing, your choice.' },
  { title: 'Sled', prompt: 'A sled, loaded with gifts.' },
  { title: 'Mushroom house', prompt: 'A house inside a mushroom.' },
  { title: 'Space station', prompt: 'A small space station module with solar panels.' },
  { title: 'Cake', prompt: 'A birthday cake with candles.' },
  { title: 'Train', prompt: 'A locomotive with its wagons.' },
  { title: 'Penguin', prompt: 'A penguin on an ice floe.' },
  { title: 'Tree house', prompt: 'A tree house with a ladder.' },
  { title: 'Lander', prompt: 'A lander touching down on the Moon.' },
  { title: 'Ice cream', prompt: 'An ice cream: cone, scoops, toppings.' },
  { title: 'Fountain', prompt: 'A town square fountain.' },
  { title: 'Fireplace', prompt: 'A fireplace with stockings hung.' },
  { title: 'Owl', prompt: 'An owl on a branch.' },
  { title: 'Satellite', prompt: 'A satellite with an antenna dish.' },
  { title: 'Gingerbread house', prompt: 'A gingerbread house, icing on the roof.' },
  { title: 'Skyscraper', prompt: 'The tallest skyscraper you can fit.' },
  { title: 'Reindeer', prompt: 'A reindeer, antlers and all.' },
  { title: 'Campfire', prompt: 'A campfire with logs to sit on.' },
  { title: 'UFO', prompt: 'A flying saucer abducting a cow.' },
  { title: 'Carousel', prompt: 'A carousel with a striped roof.' },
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
export const cleanBuild = (raw: unknown): { build: Build; dropped: string[] } => {
  const dropped: string[] = [];
  const parts: Part[] = [];
  const seen = new Set<string>();
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { parts?: unknown }).parts) ? (raw as { parts: unknown[] }).parts : [];
  for (const p of list) {
    if (parts.length >= MAX_PARTS) {
      dropped.push('more parts than cells');
      break;
    }
    if (!Array.isArray(p) || (p.length !== 6 && p.length !== 7) || !p.every((n) => Number.isInteger(n))) {
      dropped.push('not a part');
      continue;
    }
    const [s, x, y, z, r, k, m = 0] = p as number[];
    if (s! < 0 || s! >= SHAPES.length || r! < 0 || r! > 3 || k! < 0 || k! >= PALETTE.length || m < 0 || m >= MATERIALS.length) {
      dropped.push('unknown shape, turn, colour or material');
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
    parts.push([s!, x!, y!, z!, r!, k!, m]);
  }
  return { build: { v: 2, parts }, dropped };
};
