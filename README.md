# Spider Daily

**One build prompt a day. Seven shapes, 64 colours, four materials, an island to build on. Show r/ what you can make.**

Spider Daily is a daily 3D building game for Reddit, made with [Devvit Web](https://developers.reddit.com/docs).
Every day at midnight UTC a new post appears with the day's challenge — *Lighthouse*, *Snowman*, *Windmill*, *Carousel*.
You build it on a little island diorama standing in clear water, tap **Submit**, and the community votes the best builds of
the day. No part budget: the 12 × 12 × 12 grid is the only limit.

![day](docs/build.png) ![night](docs/night.png)

## How to play

| | |
|---|---|
| **Tap** the ground or a part | places the chosen shape there (on top of, or beside, what you tapped) |
| **Drag** | turns the view · **pinch / wheel** zooms · two fingers pan |
| **Build · Paint · Turn · Erase** | what a tap does |
| **Colour** | an 8 × 8 palette: eight hue families, light to dark |
| **Matte · Glass · Metal · Glow** | what the part is made of: glass shows what is behind it, metal mirrors the sky, glow shines |
| **☀ / ☾** | lights on / off: at night only the glowing parts give light, and they light what is near them |
| **1–7**, **R**, **C**, **M**, **L**, **Ctrl+Z / Ctrl+Y** | shape, rotate, colour, material, lights, undo / redo (keyboard) |
| **✎ Edit** (Tab) | tap a part: it comes off the grid as a free shape, modelled the Spider Paint way — **1 / 2 / 3** select points / lines / faces (Shift or ＋ adds), **G** grab (X / Y / Z lock, snaps to ⅛), **S** scale, **E** extrude, **Ctrl+R** loop cut, **A** all, **X** delete faces |
| **Submit** | puts your build in today's gallery — you can keep improving it and submit again |
| **Gallery** | today's builds, best first; one vote per build. Tap one: it opens live, on a turntable, with its own light switch |

The feed card shows today's challenge, how many people built it and the best build so far, drawn live.

![feed card](docs/card.png) ![gallery](docs/gallery.png)

## Why the models hold up

Building is snapped to a 12 × 12 × 12 grid of cells, one part per cell, so the model can't go wrong:

- every shape (cube, slab, wedge, gable, pyramid, cylinder, post) is a convex solid inside its cell, in four turns;
- a face whose side of the cell is fully covered by its neighbour is never made, and nor is a bottom that sits on the ground,
  so a build has **no hidden faces inside it and no two faces ever overlap in one plane** (no z-fighting, from any angle);
- glass is the one exception that keeps its neighbour's face — you see the wall behind a window — and two glass parts side by
  side make one clear block;
- corners are welded, so the edge lines show the real outline: a wall of cubes is one wall, a cylinder is round.

Free shapes keep it up: every part taken off the grid is a closed solid, and extrude (one face or a whole region) and loop
cut leave it closed, with no face inside out.

`npm test` (`dev/test.mjs`) proves it with 3Draft's own checks — every shape in every turn, every pair of neighbours in
every turn, side and material, the island itself, hundreds of random builds — through `findCoplanar` and `validate`.

## Under the hood

- **Renderer**: [3Draft](https://github.com/Pengeszikra/3Draft), my headless 3D engine (WebGPU, WebGL2 fallback, an SVG
  renderer for the feed card and thumbnails). A copy of its `dist` sits in `src/client/engine/<commit>/`.
- **Client**: `src/client/game.*` (the editor, expanded view) and `src/client/splash.*` (the inline feed card).
- **Server**: Hono on Devvit (`src/server`): today's challenge, saving drafts, submissions, votes — all in Redis — and a
  scheduled job that posts each day's challenge.
- **Shared**: `src/shared/daily.ts` — the 30 challenges, the day count, and the build rules both sides enforce.

## Spider Paint, ported

Spider Daily is a daily-game edition of **[Spider Paint](https://github.com/Pengeszikra/Spider-Paint)**, the 3D scene
builder I first made in 2012 and have revived on 3Draft (see also [spi3der](https://github.com/Pengeszikra/spi3der) and the
terminal edition [spi3derr](https://github.com/Pengeszikra/spi3derr)). I own the IP. For Reddit it is rebuilt around one
idea: a shared prompt every day, a grid that makes clean models easy, and a gallery to vote in.

## Develop

```sh
npm install
npm run local      # a stand-in for Reddit at http://localhost:5174 (no Devvit account needed)
npm test           # the modelling checks
npm run login      # devvit login
npm run dev        # devvit playtest in your test subreddit
npm run deploy     # devvit upload
```

MIT licence. Made by [Péter Vívó](https://dev.to/pengeszikra).
