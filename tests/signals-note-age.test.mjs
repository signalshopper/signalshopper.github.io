// The age a note is given on the Symbols and Providers pages (signals/src/feed.js), at the day it turns from months to years.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The site's package.json does not mark .js files as modules. They are copied into a folder that does, and read from there.
const copy = mkdtempSync(join(tmpdir(), 'signals-note-age-'));
let agoText;
try {
  cpSync(new URL('../signals/src/', import.meta.url), copy, { recursive: true });
  writeFileSync(join(copy, 'package.json'), '{"type":"module"}');
  ({ agoText } = await import(pathToFileURL(join(copy, 'feed.js'))));
} finally {
  rmSync(copy, { recursive: true, force: true });
}

test('a note 730 days old is 23 months old, and no note is "1 years" old', () => {
  const now = Date.parse('2026-12-27T18:00:00Z');
  const old = (days) => agoText(now - days * 86400000, now);
  assert.deepEqual([729, 730, 731].map(old), ['23 months ago', '23 months ago', '2 years ago']);
  for (let days = 0; days < 2200; days += 1) assert.doesNotMatch(old(days), /^1 /, `day ${days}`);
});
