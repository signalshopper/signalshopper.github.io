// The views in signals/ are whole: every file one of their scripts names is there.
//
// The views are plain modules, with no build step. A script names each file it needs, and the browser fetches it.
// When one named file is missing, the script that names it does not run, and neither does any script that imports
// that one. So one file left out of signals/ can empty every card on a page, and the other tests here would not
// notice: they read the files that are there.
//
// signals/ is held to two things. Every file a script or page of signals/ names must be there, the site's own
// files among them. And every file of signals/ that a page or script of the site's own names must be there.
// What the site's own files name elsewhere is not looked at here.
//
// It reads words, not a parse of each script: "import ... from", "export ... from", a bare "import '...'",
// "import('...')" with its address written out and no ".catch(" straight after it, and "new URL('...',
// import.meta.url)", which is how a view names a page or a file beside it. An "import('...')" with ".catch(" straight
// after it is asked for softly: the script goes on without the file. Such a file may be missing only when it is on
// the short list below, MAY_BE_MISSING, so that a file left out by mistake is told of whichever way it is asked for.
// In a page: each <script src>, and the same inside each inline module. An address that starts "./" or "../" is
// beside the file that names it, and one that starts "/" is from the top of the site. Any other address is not a
// file here.
//
// The workspace keeps the same reading as a tool of its own, which its runbook for an install runs on the site's
// worktree before the pull request is opened. Nothing holds the two together but this line and the runbook: a
// change to one is carried to the other.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = SITE;
const signals = join(site, 'signals');

const SKIP = new Set(['.git', 'node_modules', '.claude']);
// The site's own tests, at the top of the site only. They are not pages: no visitor's browser runs one, and a
// test may write an address as an example. A served folder of that name, deeper down, is read like any other.
const SKIP_AT_THE_TOP = new Set(['tests']);
// The files a script may ask for softly that are not here, each with its reason. A file comes off the list when it is
// installed, or when no script asks for it: a test holds both.
const MAY_BE_MISSING = [
  // The row "What is running", which the Engine page's script never loads on this site.
  'signals/src/panel/engines.mjs',
];
const QUOTED = `['"]([^'"\\n]+)['"]`;
const IN_A_SCRIPT = [
  new RegExp(`(?:^|[;\\n}])\\s*(?:import|export)\\b[^;'"\`]*?\\bfrom\\s*${QUOTED}`, 'g'),
  new RegExp(`(?:^|[;\\n}])\\s*import\\s*${QUOTED}`, 'g'),
  new RegExp(`\\bimport\\s*\\(\\s*${QUOTED}\\s*\\)(?!\\s*\\.catch\\s*\\()`, 'g'),
  new RegExp(`\\bnew\\s+URL\\(\\s*${QUOTED}\\s*,\\s*import\\.meta\\.url\\s*\\)`, 'g'),
];
const SOFTLY = [new RegExp(`\\bimport\\s*\\(\\s*${QUOTED}\\s*\\)\\s*\\.catch\\s*\\(`, 'g')];
const addressesIn = (script, patterns = IN_A_SCRIPT) => patterns.flatMap((pattern) => [...script.matchAll(pattern)].map((found) => found[1]));

function addressesInPage(page, patterns = IN_A_SCRIPT) {
  const found = [];
  for (const [, attributes, body] of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attributes);
    if (src && patterns === IN_A_SCRIPT) found.push(src[1]);
    else if (!src && /\btype\s*=\s*["']module["']/i.test(attributes)) found.push(...addressesIn(body, patterns));
  }
  return found;
}

function filesUnder(folder, top = true) {
  const found = [];
  for (const name of readdirSync(folder).sort()) {
    if (SKIP.has(name) || (top && SKIP_AT_THE_TOP.has(name))) continue;
    const path = join(folder, name);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path, false));
    else if (/\.(js|mjs|html)$/.test(name)) found.push(path);
  }
  return found;
}

const inside = (folder, path) => path === folder || path.startsWith(folder + sep);

/**
 * Every file named that signals/ is held to: [{ from, names, wants, there }], each path written from the top of the site.
 * `site` and `signals` are this site's, or a made folder's that a test gives. With `patterns` SOFTLY, the files that
 * are asked for softly and not the others.
 */
function named(gone = [], site = SITE, signals = join(site, 'signals'), patterns = IN_A_SCRIPT) {
  const short = (path) => relative(site, path).split(sep).join('/');
  const out = [];
  for (const file of filesUnder(site)) {
    const words = readFileSync(file, 'utf8');
    const names = file.endsWith('.html') ? addressesInPage(words, patterns) : addressesIn(words, patterns);
    for (const name of new Set(names)) {
      const path = name.split(/[?#]/)[0];
      let wants;
      if (path.startsWith('./') || path.startsWith('../')) wants = resolve(dirname(file), path);
      else if (path.startsWith('/') && !path.startsWith('//')) wants = join(site, path);
      else continue;
      if (!inside(site, wants)) continue;
      if (!inside(signals, wants) && !inside(signals, file)) continue;
      out.push({ from: short(file), names: name, wants: short(wants), there: existsSync(wants) && !gone.includes(short(wants)) });
    }
  }
  return out;
}
const askedSoftly = (gone, site) => named(gone, site, undefined, SOFTLY);
const missing = (gone, site) => [
  ...named(gone, site).filter((one) => !one.there).map(({ from, names, wants }) => `${from} names "${names}", and ${wants} is not there.`),
  ...askedSoftly(gone, site).filter((one) => !one.there && !MAY_BE_MISSING.includes(one.wants))
    .map(({ from, names, wants }) => `${from} asks softly for "${names}", and ${wants} is not there and not on the list of files that may be missing.`),
];

test('every file a script of signals/ names is there, and every file of signals/ that the site names', () => {
  assert.deepEqual(missing(), []);
});

test('the reading finds the files it is there to hold', () => {
  const all = named();
  const has = (from, wants) => all.some((one) => one.from === from && one.wants === wants);
  // A page of the site's own that loads the views, and an inline module that imports one.
  assert.ok(has('quantitative-signals/live.html', 'signals/src/app.js'));
  assert.ok(has('host/index.html', 'signals/src/checker.js'));
  // A script of the site's own that imports a view from the top of the site.
  assert.ok(has('assets/my-signals-page.js', 'signals/src/embed.js'));
  // A view that imports a view, and a view that imports a file of the site's own. No view names a page today.
  assert.ok(has('signals/src/embed.js', 'signals/src/signal-heatmap.js'));
  assert.ok(has('signals/src/panel-live.js', 'assets/run-timing.mjs'));
  assert.ok(has('signals/src/signal-heatmap.js', 'signals/src/model-line.js'));
  // The list of models and the models page are gone since the install of 19 December 2026, and nothing names either.
  assert.deepEqual(all.filter((one) => /\/models(-page|-shown|-made-up)?\.(js|html)$/.test(one.wants)), []);
  assert.ok(all.length > 150, `${all.length} named files were found`);
});

test('the site\'s own tests are left out at the top only: a served folder named tests is read like any other', (t) => {
  // A made site. Each script names a file that is not there.
  const made = mkdtempSync(join(tmpdir(), 'signals-whole-'));
  t.after(() => rmSync(made, { recursive: true, force: true }));
  const write = (name, words) => { mkdirSync(dirname(join(made, name)), { recursive: true }); writeFileSync(join(made, name), words); };
  write('tests/a.test.mjs', "import '../signals/src/gone-a.js';\n");
  write('signals/tests/b.js', "import './gone-b.js';\n");
  write('signals/src/tests/c.mjs', "import x from './gone-c.mjs';\n");
  write('pages/tests/d.html', '<script type="module" src="/signals/src/gone-d.js"></script>\n');
  write('signals/src/whole.js', "import './beside.js';\n");
  write('signals/src/beside.js', 'export {};\n');
  write('.git/e.js', "import '../signals/src/gone-e.js';\n");
  write('node_modules/f/g.js', "import '../../signals/src/gone-g.js';\n");
  assert.deepEqual(filesUnder(made).map((path) => relative(made, path).split(sep).join('/')), [
    'pages/tests/d.html', 'signals/src/beside.js', 'signals/src/tests/c.mjs', 'signals/src/whole.js', 'signals/tests/b.js',
  ]);
  assert.deepEqual(missing([], made), [
    'pages/tests/d.html names "/signals/src/gone-d.js", and signals/src/gone-d.js is not there.',
    'signals/src/tests/c.mjs names "./gone-c.mjs", and signals/src/tests/gone-c.mjs is not there.',
    'signals/tests/b.js names "./gone-b.js", and signals/tests/gone-b.js is not there.',
  ]);
  // On this site: the tests at the top are not read, and no served folder is left out.
  const read = filesUnder(site).map((path) => relative(site, path).split(sep).join('/'));
  assert.equal(read.some((name) => name.startsWith('tests/')), false);
  assert.ok(read.includes('signals/src/model-line.js') && read.includes('assets/operations-live.js'));
});

test('the model line is there while every card reads it, its absence would be told, and the list of models is gone', () => {
  // Every card that draws a model line reads model-line.js, which reads the feed's checker alone. Without it no card is drawn.
  const views = ['contracts', 'health', 'heatmap', 'moves', 'notes', 'top10', 'trades', 'zones'];
  const all = named();
  const reads = (from, wants) => all.some((one) => one.from === from && one.wants === wants);
  for (const view of views) assert.ok(reads(`signals/src/signal-${view}.js`, 'signals/src/model-line.js'), view);
  assert.deepEqual(all.filter((one) => one.from === 'signals/src/model-line.js').map((one) => one.wants), ['signals/src/feed.js']);
  assert.ok(existsSync(join(signals, 'src', 'model-line.js')));
  // The list of models, its three sister files and the models page left with the install of 19 December 2026.
  for (const gone of ['src/models.js', 'src/models-page.js', 'src/models-shown.js', 'src/models-made-up.js', 'docs/models.html']) {
    assert.equal(existsSync(join(signals, ...gone.split('/'))), false, gone);
  }
  // The same reading, with that one file taken as gone: this is what the first test would say.
  assert.deepEqual(missing(['signals/src/model-line.js']).sort(),
    views.map((view) => `signals/src/signal-${view}.js names "./model-line.js", and signals/src/model-line.js is not there.`));
});

test('a file asked for softly may be missing only when it is on the list, and one asked for plainly never', () => {
  // What counts as naming a file in a script, and what as asking for one softly.
  const script = [
    "import a from './a.js';",
    "const plain = await import('./b.js');",
    "const kept = await import('./c.js').then((found) => found);",
    'const soft = await import("./not-d.mjs").catch(() => null);',
    "const also = await import('./not-e.mjs')\n  .catch(() => null);",
    "await import(where).catch(() => null);",
  ].join('\n');
  assert.deepEqual(addressesIn(script).sort(), ['./a.js', './b.js', './c.js']);
  assert.deepEqual(addressesIn(script, SOFTLY).sort(), ['./not-d.mjs', './not-e.mjs']);
  assert.deepEqual(addressesInPage(`<script type="module">${script}</script><script src="./f.js"></script>`, SOFTLY).sort(), ['./not-d.mjs', './not-e.mjs']);

  // On this site: the Engine page's script asks softly for the row it does not draw here, and the file is not held.
  const panel = readFileSync(join(signals, 'src', 'panel', 'panel.mjs'), 'utf8');
  assert.match(panel, /await import\("\.\/engines\.mjs"\)\.catch\(\(\) => null\)/);
  assert.equal(existsSync(join(signals, 'src', 'panel', 'engines.mjs')), false);
  assert.equal(named().some((one) => one.wants === 'signals/src/panel/engines.mjs'), false);
  // The list is no longer than it need be: each file on it is asked for softly, and is not there.
  const soft = askedSoftly();
  for (const name of MAY_BE_MISSING) {
    assert.ok(soft.some((one) => one.wants === name), `${name} is on the list, and no script asks for it softly`);
    assert.equal(existsSync(join(site, name)), false, `${name} is there now, so it comes off the list`);
  }
  // The admin page asks softly for the views' list of letters, for its Labels tab. The file came with the install of
  // 19 December 2026, so it is on no list: taken away again, the first test would tell of it.
  assert.ok(soft.some((one) => one.from === 'assets/admin-page.js' && one.wants === 'signals/src/model-labels.js' && one.there));
  assert.ok(missing(['signals/src/model-labels.js']).some((line) => line.startsWith('assets/admin-page.js asks softly for "/signals/src/model-labels.js"')));
  // The same script names the files it cannot run without, and each is there.
  for (const wants of ['judge.mjs', 'probe.mjs', 'when.mjs', 'work.mjs', 'market.mjs']) {
    assert.ok(named().some((one) => one.from === 'signals/src/panel/panel.mjs' && one.wants === `signals/src/panel/${wants}` && one.there), wants);
  }

  // A made site: a soft import of a file that is not there is told, unless the file is on the list. A plain one always is.
  const made = mkdtempSync(join(tmpdir(), 'signals-soft-'));
  try {
    mkdirSync(join(made, 'signals', 'src'), { recursive: true });
    writeFileSync(join(made, 'signals', 'src', 'soft.js'), 'const row = await import("./gone-soft.mjs").catch(() => null);\n');
    writeFileSync(join(made, 'signals', 'src', 'whole.js'), 'const row = await import("./plain.js").catch(() => null);\n');
    writeFileSync(join(made, 'signals', 'src', 'listed.js'), 'const row = await import("./panel/engines.mjs").catch(() => null);\n');
    writeFileSync(join(made, 'signals', 'src', 'page.html'), '<script type="module">await import("./gone-page.mjs").catch(() => null);</script>\n');
    writeFileSync(join(made, 'signals', 'src', 'plain.js'), "const row = await import('./gone-plain.mjs');\n");
    assert.deepEqual(missing([], made), [
      'signals/src/plain.js names "./gone-plain.mjs", and signals/src/gone-plain.mjs is not there.',
      'signals/src/page.html asks softly for "./gone-page.mjs", and signals/src/gone-page.mjs is not there and not on the list of files that may be missing.',
      'signals/src/soft.js asks softly for "./gone-soft.mjs", and signals/src/gone-soft.mjs is not there and not on the list of files that may be missing.',
    ]);
  } finally {
    rmSync(made, { recursive: true, force: true });
  }
});

test('the panel of where two models differ is given the site\'s colours and font with the other views', () => {
  const css = readFileSync(join(site, 'assets', 'inside.css'), 'utf8');
  const [, list] = /((?:signal-[a-z0-9-]+,\s*)+signal-[a-z0-9-]+)\s*\{\s*--ss-bg:/.exec(css);
  const given = list.split(/,\s*/);
  for (const view of ['signal-heatmap', 'signal-top10', 'signal-contracts', 'signal-differ']) assert.ok(given.includes(view), view);
  // The Symbols page draws it, and that page loads this stylesheet.
  assert.match(readFileSync(join(signals, 'src', 'symbol-page.js'), 'utf8'), /createElement\('signal-differ'\)/);
  assert.ok(readFileSync(join(site, 'quantitative-signals', 'symbol.html'), 'utf8').includes('/assets/inside.css'));
});
