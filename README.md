# Spider Daily

**Build a little town in 3D, on Reddit: click houses, towers, roads, water and hills onto a plot, then post it with `/daily`.**

![a small town on its plot](reddit/client/cover.webp)

Spider Daily is [Spider Paint](https://github.com/Pengeszikra/Spider-Paint) with the town builder, as a
[Devvit Web](https://developers.reddit.com/docs) app. The whole program runs in the post: the build buttons, the flying,
the edit mode, the materials.

## On Reddit

- **The app's post** opens an empty plot with the build buttons out (a moderator makes one from the subreddit's menu;
  installing the app makes the first).
- **`/daily my title`** (or the /daily key at the top) posts what is on screen as a new post. Its feed card is the
  model's turntable.
- **A daily post** opens that model to look round it; nothing can be edited there.

## Building

| button | what a click does |
| --- | --- |
| **1 House, 2 Tower** | a house, a tower; again on the same place: one floor more |
| **3 Trees, 4 Road, 5 Water, 6 Meadow, 7 Hill, 8 Rock** | the ground and what stands on it |
| **9 Remove** | one floor less, at last the whole house |
| **Parts** | what fits on the free places of the houses |
| the style's name | the same plan in the next of six styles |

A drag turns the view, Shift + drag builds along; W A S D, R F, Space, 0 and T fly as always. U: undo, Esc: out. In the
editor the same is `/build` (`/build demo`: a small town).

## Develop

```sh
npm install
npm start                # the editor in a browser
npm run reddit:build     # the Reddit app into dist/
npm run reddit:local     # that build as on Reddit: http://localhost:5174 (no Reddit account needed)
npm run reddit:login     # devvit login
npm run reddit:dev       # a playtest in your test subreddit
npm run reddit:upload    # checks, build, then devvit upload
npm run reddit:publish   # the same, then asks Reddit for the review
```

- `reddit/build.mjs`: copies the program as it is and puts its inline scripts into files (Reddit runs no inline ones).
- `reddit/client`: the feed card and `host.js` (`/daily`, the viewer); `reddit/server`: what a post is, kept in Redis.
- One request to Reddit takes 4 MB, so a packed scene is at most 2.9 MB. The shared model library cannot be reached there.

The package is `private`: there is no npm package. Changes of Spider Paint come over with its `npm run transfer`
(TRANSFER.md). The earlier Reddit workbench is commit `31fae1d`; the older games are on the `challenge` and `blocks` branches.

MIT licence. Made by [Péter Vívó](https://dev.to/pengeszikra).
