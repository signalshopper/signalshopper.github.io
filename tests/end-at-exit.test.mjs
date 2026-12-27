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
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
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

/**
 * What a file loads by a relative address, itself first: from "import ... from", from "import(...)" and from "require(...)". The
 * address may stand between any quotes, be put together from pieces that are all written out, or stand in a new URL(...) there.
 * In a new URL(...) it may also be a bare name, which is a relative address there; anywhere else a bare name is a package.
 * Not followed: anything else, such as an address with a value in it, one that was put into a name before, one with a remark
 * before it, and a package.
 */
const loads = (file, seen = new Set()) => {
  if (seen.has(file) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return seen;
  seen.add(file);
  const text = readFileSync(file, 'utf8').replace(/['"`]\s*\+\s*['"`]/g, ''); // pieces that are written out become one
  for (const [, dotted, bare] of text.matchAll(/\b(?:from|import|(?:import|require)\s*\(\s*(?:[\w$.]+[\s(]+)*)\s*['"`](?:(\.{1,2}\/[^'"`?#]+)|(?<=\bURL\s*\(\s*['"`])([^'"`?#]+))/g)) loads(resolve(dirname(file), dotted ?? bare), seen);
  return seen;
};
// A signal's time limit is the one that was seen to make a file stay, and it can be written in many ways. So the signal's bare name
// is enough, in a remark too. The other three are seen where they are called by their own names, and not by another one.
const OWES = /\bcreateServer\s*\(|\bAbort(?:Signal)\b|\bnew Request\s*\(|(?:(?<![\w$.]|\b(?:async|function) )|\bglobalThis\.)fetch\s*\(/;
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
  // Each call, and the signal's name, is put together from two parts, or this file would come under the rule itself.
  const call = (name, rest) => `${name}(${rest}\n`;
  const SIGNAL = 'Abort' + 'Signal';
  const files = {
    'ask.mjs': call('export const ask = () => fetch', "'/');"),
    'a.test.mjs': call("import { createServer } from 'node:http';\ncreateServer", ');'),
    'b.test.mjs': call(`const limit = ${SIGNAL}.timeout`, '1000);'),
    'c.test.mjs': call('const one = new Request', "'https://example.test/');"),
    'd.test.mjs': call('await fetch', "'/');"),
    'e.test.mjs': "import { ask } from './ask.mjs';\n",
    'i.test.mjs': call('await globalThis.fetch', "'/');"),
    'f.test.mjs': `\n${LINE}${call('await fetch', "'/');")}`, // the line is there, and not as the last one
    'g.test.mjs': `${call('await fetch', "'/');")}${LINE}`, // ends as it should
    'h.test.mjs': `${call('async function fetch', ') { return 1; }')}${call('page.fetch', ');')}`, // a stand-in of its own owes nothing
    'j.test.mjs': "import { quiet } from './quiet.mjs';\nawait import('./quiet.mjs');\nconst name = './ask.mjs';\nawait import('./../' + quiet);\nawait import('ask.mjs');\nconst there = new URL('ask.mjs', import.meta.url);\n", // names a file that owes and does not load it, a folder, a package of that file's name, and that file as an address that nothing loads
    'quiet.mjs': "export const quiet = new AbortController();\n",
  };
  // Each other way to write the signal's limit, and each other way to load the file that asks. Every one is a file of its own.
  const more = [
    call(`const both = ${SIGNAL}.any`, '[]);'), call(`${SIGNAL}['timeout']`, '1000);'), call(`${SIGNAL}?.timeout`, '1000);'), call(`${SIGNAL}\n  .timeout`, '1000);'),
    `const { timeout } = ${SIGNAL};\n`, `const Limit = ${SIGNAL};\n`, `const { ${SIGNAL}: Limit } = globalThis;\n`,
    "await import('./ask.mjs');\n", 'await import("./ask.mjs");\n', 'await import(`./ask.mjs`);\n', "await import(\n  './ask.mjs'\n);\n", "await import('./ask.mjs?again=1');\n",
    "await import('./a' + 'sk.mjs');\n", "await import('./' +\n  \"ask\" + `.mjs`);\n", "await import('./ask.mjs' + '');\n", "await import(new URL('./ask.mjs', import.meta.url));\n", "await import(String(new URL('./ask.mjs', import.meta.url)));\n",
    "await import(new URL('ask.mjs', import.meta.url));\n", 'await import(String(new URL("ask.mjs", import.meta.url)));\n', "await import(new URL('a' + `sk.mjs`, import.meta.url).href);\n", "require(new URL('ask.mjs', import.meta.url).pathname);\n",
    "import './ask.mjs';\n", "export * from './ask.mjs';\n", "require('./ask.mjs');\n",
  ].map((text, at) => [`more-${at + 10}.test.mjs`, text]);
  const dir = mkdtempSync(join(tmpdir(), 'site-ends-'));
  try {
    for (const [name, text] of [...Object.entries(files), ...more]) writeFileSync(join(dir, name), text);
    const found = under(dir).filter(({ ends }) => !ends).map(({ name, why }) => `${name} ${why}`);
    assert.deepEqual(more.filter(([name]) => !found.some((one) => one.startsWith(`${name} `))).map(([, text]) => text), [], 'the rule does not see these');
    assert.deepEqual(found.filter((one) => !one.startsWith('more-')),
      ['a.test.mjs a.test.mjs', 'b.test.mjs b.test.mjs', 'c.test.mjs c.test.mjs', 'd.test.mjs d.test.mjs', 'e.test.mjs ask.mjs', 'f.test.mjs f.test.mjs', 'i.test.mjs i.test.mjs']);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
