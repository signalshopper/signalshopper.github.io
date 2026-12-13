// The front page's Tailwind classes come from a built file, assets/front-page.css, and not from the
// Tailwind script. GitHub Pages does not build, so the file is committed, and it has to be built again
// (npm run build:css) when the page's classes change. These tests fail when that was forgotten.
//   node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = read('index.html');

// The stylesheets the page links from this site, as paths from the site's root.
const linked = [...page.matchAll(/<link\b[^>]*>/g)]
  .map((found) => found[0])
  .filter((tag) => /rel="stylesheet"/.test(tag))
  .map((tag) => /href="([^"]*)"/.exec(tag)[1])
  .filter((href) => href.startsWith('/'))
  .map((href) => href.slice(1));

test('the front page does not load the Tailwind script', () => {
  assert.ok(!page.includes('cdn.tailwindcss.com'), 'index.html still names cdn.tailwindcss.com');
  assert.ok(!/tailwind\.config\s*=/.test(page), 'index.html still sets tailwind.config, which only the script reads');
});

test('the stylesheet the front page links is there, and is the one the build writes', () => {
  assert.ok(linked.includes('assets/front-page.css'), 'index.html does not link /assets/front-page.css');
  for (const path of linked) assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), `${path} is linked and is not in the repository`);
  assert.ok(read('assets/front-page.css').length > 1000, 'assets/front-page.css is all but empty');
  const build = JSON.parse(read('package.json')).scripts['build:css'];
  assert.ok(build && build.includes('-o assets/front-page.css'), 'the build:css script does not write assets/front-page.css');
});

test('every class on the front page has a rule in one of its stylesheets', () => {
  // The page's own <style> blocks count too. Font Awesome's classes come from its own stylesheet.
  const styles = linked.map(read).join('\n') + [...page.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((found) => found[1]).join('\n');
  const classes = new Set([...page.matchAll(/\sclass="([^"]*)"/g)].flatMap((found) => found[1].split(/\s+/)).filter(Boolean));
  assert.ok(classes.size > 50, 'the page\'s classes were not read');
  // In a stylesheet "md:grid-cols-2" is written ".md\:grid-cols-2".
  const hasRule = (name) => {
    const escaped = name.replace(/[^\w-]/g, '\\$&').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\.${escaped}(?![\\w-])`).test(styles);
  };
  const missing = [...classes].filter((name) => !/^fa[srb]?$|^fa-/.test(name) && !hasRule(name));
  assert.deepEqual(missing, [], 'these classes have no rule. Run "npm run build:css" and commit assets/front-page.css');
});
