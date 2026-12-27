// Builds the Reddit app (Devvit Web) into dist/: npm run reddit:build
//   dist/client/game.html   index.html, the whole program, as the expanded post
//   dist/client/splash.html the feed card
//   dist/server/index.cjs   the server (what a post is, /daily)
// The program is not bundled or changed: its files are copied at their own paths. Only index.html's inline scripts become
// files (Reddit's pages may not run inline ones), and host.js (the /daily command, the viewer) goes before them.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { displayVersion } from '../scripts/bump.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** index.html → { html, files: { name: text } }: every inline script in a file of its own, in the same order. */
export const splitPage = (page) => {
  const files = {};
  let n = 0;
  let modules = 0;
  const html = page
    .replace(/^  <script( type="module")?>\n([\s\S]*?)^  <\/script>$/gm, (_, module, code) => {
      const name = module ? 'main.mjs' : `inline-${++n}.js`;
      if (module && modules++) throw new Error('index.html has more than one inline module');
      files[name] = code;
      return module
        ? `  <script src="./host.js"></script>\n  <script type="module" src="./bridge.js"></script>\n  <script type="module" src="./${name}"></script>`
        : `  <script src="./${name}"></script>`;
    })
    .replace(/^\s*<link rel="manifest"[^>]*>\n/m, '')
    .replace(/<title>[^<]*<\/title>/, '<title>Spider Daily</title>');
  if (!modules) throw new Error('index.html: its module script was not found');
  if (/<script(?![^>]*\ssrc=)[^>]*>/.test(html)) throw new Error('index.html: an inline script is left');
  return { html, files };
};

const sizeOf = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).reduce((s, f) => s + (f.isFile() ? statSync(join(f.parentPath, f.name)).size : 0), 0);

export const build = async () => {
  const { build: vite } = await import('vite');
  const client = join(root, 'dist/client');
  rmSync(join(root, 'dist'), { recursive: true, force: true });
  mkdirSync(client, { recursive: true });

  // the program
  const { html, files } = splitPage(readFileSync(join(root, 'index.html'), 'utf8'));
  writeFileSync(join(client, 'game.html'), html);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(client, name), text);
  for (const f of ['src', 'engine', 'help', 'icons', 'media', 'favicon.svg', 'sky.md', 'DISCLAIMER.md', 'DISCLAIMER.hu.md']) if (existsSync(join(root, f))) cpSync(join(root, f), join(client, f), { recursive: true });
  // its scenes, without the two big stories (the shared library is not there: a post may not ask another site)
  const index = JSON.parse(readFileSync(join(root, 'models/index.json'), 'utf8'));
  index.scenes = index.scenes.filter((s) => s.kind !== 'story');
  mkdirSync(join(client, 'models'));
  writeFileSync(join(client, 'models/index.json'), `${JSON.stringify(index, null, 2)}\n`);
  for (const s of index.scenes) cpSync(join(root, 'models', s.file), join(client, 'models', s.file));
  const { name, version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  writeFileSync(join(client, 'package.json'), `${JSON.stringify({ name, version })}\n`); // (the program shows its version from it)
  writeFileSync(join(client, 'version.json'), `${JSON.stringify({ version, shown: displayVersion(version) })}\n`);

  // our side of it
  for (const f of ['host.js', 'splash.html', 'splash.css', 'cover.webp']) cpSync(join(root, 'reddit/client', f), join(client, f));
  const common = { configFile: false, root, logLevel: 'warn', publicDir: false };
  for (const entry of ['splash', 'bridge'])
    await vite({ ...common, build: { outDir: client, emptyOutDir: false, copyPublicDir: false, lib: { entry: join(root, `reddit/client/${entry}.js`), formats: ['es'], fileName: () => `${entry}.js` } } });
  await vite({
    ...common,
    ssr: { noExternal: true },
    build: { ssr: join(root, 'reddit/server/index.ts'), outDir: join(root, 'dist/server'), target: 'node22', rollupOptions: { output: { format: 'cjs', entryFileNames: 'index.cjs', codeSplitting: false } } },
  });
  return { client: sizeOf(client), server: sizeOf(join(root, 'dist/server')) };
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await build();
  console.log(`dist/client ${(s.client / 1e6).toFixed(1)} MB, dist/server ${(s.server / 1e6).toFixed(1)} MB`);
}
