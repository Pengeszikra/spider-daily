# Spider Daily

**A little 3D workbench for Reddit. The tools are things lying on it: a blade, a cube, a sphere, a cylinder, a pencil,
the origo, material cubes, a pebble, an open box, a frame, a letter, a bin and a lock. Build something small, at true size, then post it with `/daily`.**

Spider Daily is a [Devvit Web](https://developers.reddit.com/docs) app. Its own post opens the workbench; every model
posted from it with `/daily` becomes a post of its own, which opens as a viewer: the model on the workbench, turning
slowly, to look round with the sticks or a drag.

It stands on its own, apart from [Spider Paint](https://github.com/Pengeszikra/Spider-Paint) and
[Spider-Diorama](https://github.com/Pengeszikra/spider-diorama), but it is made of their basic tools, rebuilt for a phone:
no keyboard needed, a finger, a mouse or a pen all work. (The earlier daily-challenge game is kept on the `challenge`
branch, the grid-block version on `blocks`.)

![the workbench](docs/workbench.png) ![on a phone](docs/phone.png)

## The screen

The picture fills the screen: a plain dark workbench (4 × 4 m), there so you do not start building in the middle of
space. Over it, only:

- **zen · /daily · ⏎** at the top right: zen shows only the model (again: everything back), /daily posts it, ⏎ opens
  the command line (`/daily my title`, `/undo`, `/redo`, `/clear`, `/help`, `/cube`, `/red` …);
- **two sticks** at the bottom corners: the left one moves (forward, back, sideways), the right one turns the view
  (sideways) and goes up and down; held, as on a game controller (analogue: the further, the faster);
- **↶ ↷ ⊕** at the bottom right, under the right stick: undo, redo, and the origo (see below).

Everything else is done with the things on the workbench.

## The things on the workbench

On the **left side**: the blade, a cube, a sphere, a cylinder, the pencil and the origo. On the **right side**: 17
material cubes (colours, wood, marble, steel, gold, glass, glow) and the bin. At the **back**, Spider Paint's newer tools: the pebble (smooth), the open box (hollow), the frame
(beams) and the letter (a text). At the **front**: the lock.

A **tap** on a thing picks it up (it rises off the workbench, a ring under it); a tap on it again, or carrying it (or the
blade's dot) back onto its place, puts it down. A thing can also be **carried**: dragged off its place and let go where
it should go. The mouse shows a thing's name over it.

| | |
|---|---|
| **cube · sphere · cylinder** | picked up: a copy of it (a 0.5 m cube, a 0.6 m sphere, a 0.4 × 0.5 m cylinder) in the middle of the workbench (or under the origo), with the gizmo on it; carried: the copy goes where it is let go, standing on that surface (a slope, a wall, another model) |
| **the gizmo** | on the model you tapped. The **ring** round its foot turns it (15° steps); the four **arrows** move it along that line, its foot following the surface; the model itself, or the **dot**, carries it over the surfaces under the finger; **▼ ▲** size it (a tap: 10 %, a drag: freely; a drag that starts down stays a shrink); the small circle's **arrows** lean it; **+** copies it (a tap: beside it; a drag: the copy comes along) |
| **the face gizmo** | a tap on the model under the gizmo (or on its dot): the face you tapped. Its **arrow** pushes the face out (or in), new side faces and all; **⤡** sizes the face round its middle (a taper, an inset); **+** puts a copy of the whole model onto that face (stacking). The same face again: back to the gizmo |
| **a material cube** | in the hand: a tap on a face paints it at once, a drag paints every face it goes over, a double tap on a model paints the whole model; carried off its place: it is in the hand, painting what it goes over |
| **the blade** | in the hand: a tap on a model lays the katana there, across the view. Its ring turns it, its dot slides it, **✂** cuts along its flat: closed halves, and the smaller part goes |
| **the pencil** | in the hand: draw a closed shape on a surface with one finger (end where you began): a solid standing on it, 25 cm high; its **↕** knob sets the height. Another thing in the hand: the knob is gone |
| **the pebble** | in the hand: a tap on a model makes it smooth (a cube melts into a ball, a pushed-out cube into a body); again: its edges are back |
| **the open box** | in the hand: a tap on a face makes the model hollow and open there (a box, a cup, a vase); another face: open too; a tap into an opening closes it |
| **the frame** | in the hand: a tap on a model turns its edges into beams; again: its faces are back |
| **the letter** | tapped: write a text (`/text hello`), it stands on the workbench as a model; carried: it stands where the letter is let go. Accented letters too |
| **the bin** | a model carried into it (by itself, its dot or its + copy) is thrown away |
| **the origo** | what the camera turns round. Tapped (or ⊕): the middle of the workbench; carried onto a point or a model: that point, or that model's middle (it follows the model). Then a drag, the sticks and W A S D go round it, forward goes closer, and the view always looks at it. Put back home (tap it again, ⊕ again, or carry it back): **free flight** |
| **the lock** | locked (red, from the start): the workbench itself stays as it is. Open (green): the workbench takes materials and the blade, and a tap on the bin wipes it clean (all the models off it; ↶ brings them back). It never moves |

Smooth, hollow and frame keep the plain shape underneath: it can still be pushed, sized, painted and cut (the blade cuts what
is seen). The **↕** over the model sets how smooth it is, or how thick its walls or beams are. Smooth and hollow go together.

While a thing is in the hand, only its own handles show; the gizmo waits until the hand is empty again (Esc empties it).

A drag on the picture goes round the point it began on (or round the origo); two fingers go closer and aside; the wheel
goes toward the pointer. On a keyboard W A S D or the arrows move, R F go up and down, Q E turn, U or Ctrl+Z undoes,
Ctrl+Y or Ctrl+Shift+Z redoes, O is the ⊕ button, Delete throws the model under the gizmo away.

Every change is one undo step. The workbench (and, opened, its own changes) is kept in the browser as you go, and goes
into the post with `/daily`.

## /daily

`/daily my title` posts the models as a new post, and the page goes to it. Like Spider-Diorama's, the post's card in the
feed shows a **turntable GIF**: from where your eye is, once round the middle of the models in 6 s (96 frames, GPU frames
on a see-through background, cut to what shows; smaller until it fits a post). The card and the viewer of a daily post
also carry a line for **Spider-Diorama**, the bigger sibling (a whole little world in 3D).

![the feed card](docs/card.png)

## Why the models hold up

Every basic shape is a closed solid with its faces outward, whichever way it stands; a cut gives closed halves (the cut
face found round the rim, holes and all); a pushed-out face keeps the model closed; a sketch that crosses itself is
refused. What is smooth, hollow or a frame is closed too, and so is every letter. `npm test` (`dev/test.mjs`) checks all of it with 3Draft's own `validate`, and `npm run browser`
(`dev/browser.mjs`) works the things on the workbench in a real browser: picks up and carries shapes, moves, copies,
bins, pushes, paints (the locked and the opened workbench), cuts, sketches, sets the origo, undoes and redoes, wipes,
smooths, hollows, frames, writes,
and posts.

## Under the hood

- **Renderer**: [3Draft](https://github.com/Pengeszikra/3Draft), my 3D engine (WebGPU, WebGL2 fallback, an SVG renderer
  for the feed card). A copy of the engine sits in `src/client/engine/<commit>/`.
- **Smooth, hollow, frame**: [Spider Paint](https://github.com/Pengeszikra/Spider-Paint)'s own modules, unchanged, in
  `src/client/paint/`; `src/client/form.js` puts them on a model.
- **Client**: `src/client/game.*` (the workbench and the viewer), `src/client/geom.js` (the shapes and what the tools do
  to them), `src/client/splash.*` (the feed card).
- **Server**: Hono on Devvit (`src/server`): what a post is (the workbench or a model), and `/daily`, which makes a new
  post with the model (gzipped, in Redis). From Spider-Diorama's server.

## Develop

```sh
npm install
npm run local      # a stand-in for Reddit at http://localhost:5174 (no Devvit account needed)
npm test           # the geometry checks
npm run browser    # the workbench in a real browser (Playwright; PLAYWRIGHT=<a folder that has it>, CHROME=<a browser to use>)
npm run login      # devvit login
npm run dev        # devvit playtest in your test subreddit
npm run deploy     # checks, then devvit upload
```

MIT licence. Made by [Péter Vívó](https://dev.to/pengeszikra).
