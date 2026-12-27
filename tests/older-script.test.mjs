// A change of the site beside what is published: no script needs a name that the older copy of another does not give.
//
// Why, and what is read: tests/older-script.mjs. What to do when it fails: publish in two steps, more than ten minutes
// apart. A new name goes first in the script that gives it, and the script that uses it after. A name to be taken out
// goes the other way round: first the scripts that use it, then the one that gives it.
//
// On GitHub the change is the merge of a pull request, and it is read beside the main it is merged with. On a computer
// it is the files as they are now, beside the commit where the branch left origin/main.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apart, broken, gives, takes } from './older-script.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (args, more = {}) => execFileSync('git', args, {
  cwd: root, maxBuffer: 1 << 28, timeout: 60_000, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, ...more,
});
const line = (args) => { try { return git(args).toString().trim(); } catch { return ''; } };

/** A browser is served these. The tests and the settings of a build are not a page's. */
const served = (path) => /\.(js|mjs|html)$/.test(path) && !/^(tests|\.github)\/|^[^/]+\.config\.js$/.test(path);

/** The commit the change is read beside, or '' where there is none to be had. */
function published() {
  if (process.env.GITHUB_ACTIONS) {
    // The runner has one commit and no parent of it, but the commit itself names them. The first is main.
    const parents = [...git(['cat-file', '-p', 'HEAD']).toString().split('\n\n')[0].matchAll(/^parent (\w+)$/gm)].map((one) => one[1]);
    const from = process.env.GITHUB_BASE_REF && parents.length === 2 ? parents[0] : 'refs/heads/main';
    git(['fetch', '--quiet', '--no-tags', '--depth=1', 'origin', from]);
    return line(['rev-parse', 'FETCH_HEAD']);
  }
  return line(['merge-base', 'HEAD', 'origin/main']);
}

function siteAt(commit) {
  const files = git(['ls-tree', '-r', '-z', commit]).toString().split('\0').filter(Boolean)
    .map((entry) => { const [about, path] = entry.split('\t'); return { path, id: about.split(' ')[2] }; }).filter(({ path }) => served(path));
  const out = git(['cat-file', '--batch'], { input: files.map(({ id }) => `${id}\n`).join('') });
  const site = new Map();
  let at = 0;
  for (const { path } of files) {
    const end = out.indexOf(10, at);
    const size = Number(out.subarray(at, end).toString().split(' ')[2]);
    site.set(path, out.subarray(end + 1, end + 1 + size).toString());
    at = end + 1 + size + 1;
  }
  return site;
}

const siteNow = () => new Map(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).toString().split('\0')
  .filter((path) => path && served(path) && existsSync(join(root, path))).map((path) => [path, readFileSync(join(root, path), 'utf8')]));

const here = line(['rev-parse', '--show-prefix']) === '' && line(['rev-parse', '--is-inside-work-tree']) === 'true';

test('no script of this change needs a name that the published copy of another does not give, or takes one away', (t) => {
  if (!here && !process.env.GITHUB_ACTIONS) return t.skip('this copy of the site is not a git repository');
  const before = published();
  if (!before && !process.env.GITHUB_ACTIONS) return t.skip('this repository has no origin/main to read beside');
  assert.ok(before, 'the published site is there to read beside');
  assert.deepEqual(apart(siteAt(before), siteNow()), [], 'publish it in two steps, more than ten minutes apart: see the top of this file');
});

test('every script of the site finds what it imports, so the reading above understands how they are written', (t) => {
  if (!here) return t.skip('this copy of the site is not a git repository');
  const site = siteNow();
  assert.deepEqual(broken(site), []);
  // Each import statement is read: as many as a plain count of the lines that begin one.
  for (const [path, text] of site) {
    if (path.endsWith('.html')) continue;
    const lines = text.split('\n').filter((one) => /^\s*import\b\s*[^\s(.]/.test(one) && !/^\s*import\s*\(/.test(one)).length;
    const read = [...text.matchAll(/^[ \t]*import\s*(?:[^'"();]*?\s*from\s*)?['"][^'"]+['"]/gm)].length;
    assert.equal(read, lines, path);
  }
  assert.ok([...site].flatMap(([path, text]) => takes(path, text)).length > 300, 'and it reads a good many');
});

const A = 'signals/src/a.js', B = 'signals/src/b.js';
const site = (files) => new Map(Object.entries(files));

test('a name that a script starts to need, of a published script that does not give it, is named with both files', () => {
  const older = site({ [A]: "import { one } from './b.js';\n", [B]: 'export const one = 1;\n' });
  const newer = site({ [A]: "import {\n  one,\n  two as second,\n} from './b.js';\n", [B]: 'export const one = 1;\nexport function two() {}\n' });
  assert.deepEqual(apart(older, newer), [`${A} starts to need two from ${B}, and the published ${B} does not give it`]);
  // In two steps neither one is a pair.
  const first = site({ [A]: older.get(A), [B]: newer.get(B) });
  assert.deepEqual(apart(older, first), []);
  assert.deepEqual(apart(first, newer), []);
});

test('a name taken out while a published script needs it is named, and so is a file taken away', () => {
  const older = site({ [A]: "import { one } from './b.js';\n", [B]: 'export const one = 1;\n' });
  assert.deepEqual(apart(older, site({ [A]: '\n', [B]: '\n' })), [`${B} stops giving one, and the published ${A} needs it`]);
  assert.deepEqual(apart(older, site({ [A]: '\n' })), [`${B} is taken away, and the published ${A} imports it`]);
  const first = site({ [A]: '\n', [B]: older.get(B) });
  assert.deepEqual([...apart(older, first), ...apart(first, site({ [A]: '\n', [B]: '\n' }))], []);
});

test('a new script beside another new one is no pair: no browser holds an older copy of it', () => {
  const older = site({ [A]: '\n' });
  assert.deepEqual(apart(older, site({ [A]: "import { one } from './b.js';\n", [B]: 'export const one = 1;\n' })), []);
});

test('it reads a page\'s own script, a module taken whole, one loaded as the page runs, and names handed on', () => {
  const older = site({ [B]: 'export const one = 1;\n', 'signals/src/all.js': "export * from './b.js';\nexport { one as first } from './b.js';\n" });
  const two = 'export const one = 1;\nexport class two {}\n';
  const need = (path, text) => apart(older, new Map([...older, [B, two], [path, text]])).length;
  assert.equal(need('page.html', "<script type=\"module\">\n  import { two } from '/signals/src/b.js';\n</script>"), 1);
  assert.equal(need('page.html', "<!-- <script type=\"module\">\nimport { two } from '/signals/src/b.js';\n</script> -->"), 0);
  assert.equal(need(A, "import * as b from './b.js';\nb.two();\n"), 1);
  assert.equal(need(A, "import * as b from './b.js';\nb.one;\n"), 0);
  assert.equal(need(A, "const { two } = await import('./b.js');\n"), 1);
  assert.equal(need(A, "import { two } from './all.js';\n"), 1);
  assert.equal(need(A, "import { first } from './all.js';\n"), 0);
  assert.equal(need(A, "export { two } from './b.js';\n"), 1);
  assert.equal(need(A, "/*\nimport { two } from './b.js';\n*/\n// import { two } from './b.js';\n"), 0);
  assert.deepEqual([...gives(new Map([['x.js', 'export const { a, b: c } = d;\nexport { e as f };\nexport default 1;\nexport async function g() {}\n']]), 'x.js')].sort(), ['a', 'c', 'default', 'f', 'g']);
});
