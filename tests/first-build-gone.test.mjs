// The files left from how the site was first built are gone, and nothing the site serves asks for them.
//   node --test tests/
//
// The folders src/ and public/ held the first build's source and its defaults: a manifest named for a sample
// app, an icon that was not the logo, and the old front page's sentences. No page loaded them, and GitHub Pages
// served them all the same. The owner said yes to taking them out on 20 December 2026.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);

/** Every file the site serves that a browser reads as text: not a folder whose name begins with a dot. */
function files(folder = '') {
  return readdirSync(new URL(folder || '.', root), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') return [];
    const path = folder + entry.name;
    if (entry.isDirectory()) return files(path + '/');
    return /\.(html|js|mjs|css|json|webmanifest|txt|xml)$/.test(path) ? [path] : [];
  });
}

test('the first build’s two folders are gone', () => {
  for (const folder of ['src', 'public']) assert.equal(existsSync(new URL(folder, root)), false, `${folder}/ is back`);
});

test('no file the site serves asks for an address in either folder', () => {
  // Each quoted address, or one in url(…), is read from where its file is served, as a browser reads it: "src/…"
  // in a file at the top, "../src/…" in one a folder down, and "/src/…" anywhere all reach the first build's
  // folder; "./src/…" in a file under signals/ reaches the views' own folder, signals/src/, which stays. Two kinds
  // of file are not read: the tests, which name these folders to hold them gone, and tailwind.config.js, the first
  // build's own setting, whose one line names the files it read its classes from. Nothing builds with it.
  const SITE = 'https://site.invalid/';
  const found = [];
  for (const path of files()) {
    if (path.startsWith('tests/') || path === 'tailwind.config.js') continue;
    for (const [, address] of readFileSync(new URL(path, root), 'utf8').matchAll(/["'`(]([^"'`()\s<>]+)/g)) {
      if (!/(?:^|\/)(?:src|public)\//.test(address)) continue;
      let reached;
      try { reached = new URL(address, SITE + path); } catch { continue; }
      if (reached.origin === new URL(SITE).origin && /^\/(?:src|public)\//.test(reached.pathname)) found.push(`${path}: ${address}`);
    }
  }
  assert.deepEqual(found, []);
});
