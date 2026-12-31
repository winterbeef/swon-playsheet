// node build.mjs            → dist/ for a site served from its root
// BASE=https://you.github.io/swn/ node build.mjs   → for a site in a subfolder
import { build } from 'esbuild';
import { cpSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
// Loading the rules checks the add-on content, so a mistake stops the build and not the live sheet.
const { addon } = await import('./src/rules.js');
for (const c of addon.content) for (const e of c.effects || []) if (e.target?.computed) throw new Error(`${c.id}: the engine ignores effects on '${e.target.computed}'. Use target { rolls: ['attack'] } or { rolls: ['damage'] }.`);
const out = process.env.OUT || 'dist', base = process.env.BASE || '/';
rmSync(out, { recursive: true, force: true });
cpSync('public', out, { recursive: true });
await build({ entryPoints: ['src/app.js', 'src/background.js'], bundle: true, splitting: true, format: 'esm', target: ['es2022', 'safari16'], minify: true, legalComments: 'linked', outdir: out, logLevel: 'info', preserveSymlinks: true });
await build({ entryPoints: ['src/style.css'], minify: true, target: ['es2022', 'safari17.5', 'chrome123', 'firefox120'], outfile: out + '/style.css' });
// Each look in themes/ keeps its own styles and pictures; its look.js is already part of the app.
const { LOOKS } = await import('./src/looks.js');
for (const k of readdirSync('themes')) {
  if (!LOOKS[k]) throw new Error(`themes/${k} is not listed in src/looks.js`);
  cpSync('themes/' + k, `${out}/themes/${k}`, { recursive: true, filter: (f) => !f.endsWith('look.js') });
  await build({ entryPoints: [`themes/${k}/style.css`], minify: true, target: ['es2022', 'safari17.5', 'chrome123', 'firefox120'], outfile: `${out}/themes/${k}/style.css`, allowOverwrite: true });
}
const m = JSON.parse(readFileSync(out + '/manifest.json'));
// Owlbear refuses to install a manifest over these lengths.
for (const [k, max] of [['name', 45], ['description', 128]]) if (m[k].length > max) throw new Error(`manifest.json: ${k} is ${m[k].length} characters, Owlbear allows ${max}`);
for (const k of ['width', 'height']) if (m.action[k] !== LOOKS.classic[k]) throw new Error(`manifest.json: ${k} is ${m.action[k]}, Classic in src/looks.js says ${LOOKS.classic[k]}`);
m.icon = m.action.icon = base + 'icon.svg'; m.action.popover = base; m.background_url = base + 'background/';
writeFileSync(out + '/manifest.json', JSON.stringify(m, null, 2));
