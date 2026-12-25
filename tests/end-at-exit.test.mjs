// A test file's process ends when its tests have.
//   node --test tests/
//
// On an older Node it may stay for ever after its last test, at full use of one processor, until someone stops it. It is a
// fault of Node (nodejs/node, issue 47748), gone from version 20.12.0 on. A file can meet it when it, or a file that it
// loads, makes a signal with a time limit or a Request, starts a server, or asks something by fetch, and Node then clears
// its memory at the very end. So it comes and goes.
//
// Such a file ends with the line below. process.exit() inside the "exit" event ends the process without that last step.
// Nothing waits any more by then, so nothing is cut off, and the exit code is kept.
//
// On a Node without the fault the first test passes with the line or without it. The others hold on every Node.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LINE = "process.once('beforeExit', () => process.on('exit', () => process.exit()));\n";
const HERE = dirname(fileURLToPath(import.meta.url));

/** Runs a script in a process of its own. One that is still there ten seconds after its summary, or after a minute, is asked to end, and forced only if it is there five seconds later. */
const run = (body) => new Promise((done, fail) => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // it reports here, not to the runner of this file
  const child = spawn(process.execPath, ['--expose-gc', '--test-reporter=tap', '--input-type=module', '-e', body], { env, stdio: ['ignore', 'pipe', 'ignore'] });
  let next;
  const stopIn = (ms) => {
    clearTimeout(next);
    next = setTimeout(() => { child.kill('SIGTERM'); next = setTimeout(() => child.kill('SIGKILL'), 5000); }, ms);
  };
  let said = '';
  let told = false;
  stopIn(60000);
  child.stdout.setEncoding('utf8').on('data', (part) => {
    said += part;
    if (!told && /^# duration_ms /m.test(said)) { told = true; stopIn(10000); }
  });
  child.on('error', (error) => { clearTimeout(next); fail(error); });
  child.on('close', (status, stopped) => { clearTimeout(next); done({ told, status, stopped, said }); });
});

test('the file that stayed for ever ends within seconds of its last test, with the memory cleared at its end', async () => {
  const file = JSON.stringify(pathToFileURL(join(HERE, 'check-live.test.mjs')).href);
  const { told, status, stopped } = await run(`process.on('exit', () => globalThis.gc()); await import(${file});`);
  assert.deepEqual({ told, status, stopped }, { told: true, status: 0, stopped: null });
});

test('with the line a file that fails still fails, and what its tests set for the end is still done', async () => {
  const { status, stopped, said } = await run(`import { test } from 'node:test';
    test('fails', () => { process.on('exit', (code) => console.log('heard at the end: ' + code)); throw new Error('made up'); });
    ${LINE}`);
  assert.deepEqual([status, stopped], [1, null]);
  assert.match(said, /^# fail 1$/m);
  assert.match(said, /^heard at the end: 1$/m);
});

/** What a file loads by a relative import, itself first. */
const loads = (file, seen = new Set()) => {
  if (seen.has(file) || !existsSync(file)) return seen;
  seen.add(file);
  for (const [, , to] of readFileSync(file, 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*(['"])(\.{1,2}\/[^'"]+)\1/g)) loads(resolve(dirname(file), to), seen);
  return seen;
};
const OWES = /\bcreateServer\s*\(|\bAbortSignal\s*\.\s*(?:timeout|any)\s*\(|\bnew Request\s*\(|(?:(?<![\w$.]|\b(?:async|function) )|\bglobalThis\.)fetch\s*\(/;
const under = (dir) => readdirSync(dir).filter((name) => name.endsWith('.test.mjs')).flatMap((name) => {
  const why = [...loads(join(dir, name))].find((file) => OWES.test(readFileSync(file, 'utf8')));
  return why ? [{ name, why: relative(dir, why), ends: readFileSync(join(dir, name), 'utf8').endsWith(`\n${LINE}`) }] : [];
});

test('every test file that can stay ends with the line', () => {
  const found = under(HERE);
  assert.ok(found.some(({ name }) => name === 'check-live.test.mjs'), 'check-live.test.mjs stayed for ever, so the rule must find it');
  const without = found.filter(({ ends }) => !ends).map(({ name, why }) => `${name}, by ${why}`);
  assert.deepEqual(without, [], `end these files with the line ${LINE.trim()} They are: ${without.join('; ')}`);
});

test('the rule finds a new file, whichever way it can stay, and lets the others be', () => {
  // Each call is put together from two parts, or this file would come under the rule itself.
  const call = (name, rest) => `${name}(${rest}\n`;
  const files = {
    'ask.mjs': call('export const ask = () => fetch', "'/');"),
    'a.test.mjs': call("import { createServer } from 'node:http';\ncreateServer", ');'),
    'b.test.mjs': call('const limit = AbortSignal.timeout', '1000);'),
    'c.test.mjs': call('const one = new Request', "'https://example.test/');"),
    'd.test.mjs': call('await fetch', "'/');"),
    'e.test.mjs': "import { ask } from './ask.mjs';\n",
    'i.test.mjs': call('await globalThis.fetch', "'/');"),
    'f.test.mjs': `\n${LINE}${call('await fetch', "'/');")}`, // the line is there, and not as the last one
    'g.test.mjs': `${call('await fetch', "'/');")}${LINE}`, // ends as it should
    'h.test.mjs': `${call('async function fetch', ') { return 1; }')}${call('page.fetch', ');')}`, // a stand-in of its own owes nothing
  };
  const dir = mkdtempSync(join(tmpdir(), 'site-ends-'));
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    assert.deepEqual(under(dir).filter(({ ends }) => !ends).map(({ name, why }) => `${name} ${why}`),
      ['a.test.mjs a.test.mjs', 'b.test.mjs b.test.mjs', 'c.test.mjs c.test.mjs', 'd.test.mjs d.test.mjs', 'e.test.mjs ask.mjs', 'f.test.mjs f.test.mjs', 'i.test.mjs i.test.mjs']);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
