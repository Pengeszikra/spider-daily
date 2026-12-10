# Spider Daily

**A little 3D workbench for Reddit. Four basic shapes, materials, a gizmo, a blade and a sketch pencil, at true size.
Build something small, then post it with `/daily`.**

Spider Daily is a [Devvit Web](https://developers.reddit.com/docs) app. Its own post opens the workbench; every model
posted from it with `/daily` becomes a post of its own, which opens as a viewer: the model on the workbench, turning
slowly, to look round with the sticks or a drag.

It stands on its own, apart from [Spider Paint](https://github.com/Pengeszikra/Spider-Paint) and
[Spider-Diorama](https://github.com/Pengeszikra/spider-diorama), but it is made of their basic tools, rebuilt for a phone:
no keyboard needed, a finger, a mouse or a pen all work. (The earlier daily-challenge game is kept on the `challenge`
branch, the grid-block version on `blocks`.)

![the workbench](docs/workbench.png) ![on a phone](docs/phone.png)

## The screen

The picture fills the screen. Over it, only:

- **two sticks** at the bottom corners: the left one moves (forward, back, sideways), the right one turns the view
  (sideways) and goes up and down; held, as on a game controller;
- **a button for each tool** between them (and, for the tools that need it, a row of choices above: the shapes or the
  materials);
- **zen · /daily · ↶ · ⏎** at the top right: zen shows only the model (again: everything back), /daily posts it, ↶ takes
  the last step back, ⏎ opens the command line (`/daily my title`, `/undo`, `/clear`, `/help`, `/cube`, `/red` …).

A drag on the picture goes round the point it began on (or looks round, off the models); two fingers go closer and
aside; the wheel goes toward the pointer. On a keyboard W A S D or the arrows move, R F go up and down, Q E turn, U
undoes, Esc lets go of what the tool holds.

## The tools

| | |
|---|---|
| **mesh** ▣ | a **cube** (0.5 m), a **block** (0.35 × 0.35 × 1 m), a **column** (1.2 m) or a **sphere** (0.6 m): a tap on a surface puts it there, standing on it (on a slope, a wall or another model too), and the gizmo goes onto it |
| **gizmo** ✥ | tap a model. The **ring** round its foot turns it round its up (15° steps); the four **arrows** move it along that line, its foot following the surface under it; the **dot** slides it over the surfaces under the finger; **▼ ▲** size it (a tap: 10 %, a drag: freely; down shrinks, up grows, and a drag stays a size drag); the small circle's **arrows** lean it round its foot; **+** copies it (a tap: a copy beside it; a drag: the copy is what the drag carries, the original stays); **✕** deletes it |
| **face** ⬒ | tap a face of a model. Its **arrow** pushes the face out (or in), new side faces and all; **⤡** sizes the face round its middle (a taper, an inset); **+** puts a copy of the whole model onto that face (stacking); the **swatch** paints the face (twice: the whole model) |
| **blade** ⚔ | tap a model where the blade should lie: a katana on the surface, across the view. Its ring turns it, its dot slides it, **✂** cuts the model along the blade's flat: a closed model gives closed halves, the cut faces in the current material, and the smaller part goes |
| **sketch** ✎ | draw a closed shape on a surface with one finger (end where you began): it becomes a solid standing on that surface, 25 cm high; its **↕** knob sets the height |
| **material** ◉ | pick one of 17 materials (colours, wood, marble, steel, gold, glass, glow) and tap a face (twice: the whole model). The current material is also what the new shapes, sketches and cut faces get |

Every change is one undo step (↶, U, Ctrl+Z, `/undo`). The workbench is kept in the browser as you go.

![the feed card](docs/card.png)

## Why the models hold up

Every basic shape is a closed solid with its faces outward, whichever way it stands; a cut gives closed halves (the cut
face found round the rim, holes and all); a pushed-out face keeps the model closed; a sketch that crosses itself is
refused. `npm test` (`dev/test.mjs`) checks all of it with 3Draft's own `validate`, and `npm run browser`
(`dev/browser.mjs`) builds, moves, copies, pushes, cuts, sketches and posts in a real browser.

## Under the hood

- **Renderer**: [3Draft](https://github.com/Pengeszikra/3Draft), my 3D engine (WebGPU, WebGL2 fallback, an SVG renderer
  for the feed card). A copy of the engine sits in `src/client/engine/<commit>/`.
- **Client**: `src/client/game.*` (the workbench and the viewer), `src/client/geom.js` (the shapes and what the tools do
  to them), `src/client/splash.*` (the feed card).
- **Server**: Hono on Devvit (`src/server`): what a post is (the workbench or a model), and `/daily`, which makes a new
  post with the model (gzipped, in Redis). From Spider-Diorama's server.

## Develop

```sh
npm install
npm run local      # a stand-in for Reddit at http://localhost:5174 (no Devvit account needed)
npm test           # the geometry checks
npm run browser    # the workbench in a real browser (Playwright)
npm run login      # devvit login
npm run dev        # devvit playtest in your test subreddit
npm run deploy     # checks, then devvit upload
```

MIT licence. Made by [Péter Vívó](https://dev.to/pengeszikra).
