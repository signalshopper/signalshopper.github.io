// After a deployment: is each file on the live site the file that was published?
//   node .github/check-live.mjs [https://signalshopper.com]
//
// On 13 December 2026 a deployment said it had succeeded and the live site served many empty files.
// GitHub Pages serves this repository's files as they are, so each one is fetched as a reader would
// fetch it and its bytes are compared with the commit that is checked out. A file that differs is
// read again for a while, since a copy from before may still be held close to the reader.
// It only reads. The folder's name begins with a dot, so GitHub Pages does not serve it.
//
// The files wrong at the first reading are always named, also when they are right later, so a fault
// that heals is still written down. When GITHUB_STEP_SUMMARY is set, the report is written there too.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The files of a commit that the site serves, from `git ls-tree -r -z`: not CNAME or the site's own tests, which
 *  _config.yml leaves out, and not those that begin with a dot or an underscore. */
export function served(listing) {
  return listing.split('\0').filter(Boolean).map((row) => {
    const [about, path] = row.split('\t');
    return { path, hash: about.split(' ')[2] };
  }).filter(({ path }) => path !== 'CNAME' && !path.startsWith('tests/') && !path.split('/').some((part) => /^[._]/.test(part)));
}

/** The name git gives a file's bytes. */
export function hashOf(bytes) {
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

/** What is wrong with a file as it was served, or '' when it is the file that was published. */
export function wrong(file, status, bytes) {
  if (status !== 200) return `answered ${status}`;
  if (hashOf(bytes) === file.hash) return '';
  return bytes.length === 0 ? 'EMPTY' : `CHANGED, not the published file (${bytes.length} bytes)`;
}

/** What is wrong, in the words a person searching the log would look for: missing, empty or changed. */
export function said(why) {
  return why === 'answered 404' ? 'MISSING, answered 404' : why;
}

/** Read every file, then those that were wrong again, until none is or the tries run out. Gives back what is still wrong.
 *  The files wrong at the first reading are named at once. Those that are right later are named again, as healed. */
export async function check(files, site, { get = fetch, tries = 13, wait = () => new Promise((go) => setTimeout(go, 60000)), say = console.log } = {}) {
  const byPath = (a, b) => (a.path < b.path ? -1 : 1);
  let left = files;
  let found = [];
  let first = [];
  let n;
  for (n = 1; n <= tries; n += 1) {
    if (n > 1) await wait();
    found = [];
    const queue = [...left];
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const url = `${site}/${file.path.split('/').map(encodeURIComponent).join('/')}`;
        let why;
        let got;
        try {
          const answer = await get(url, { signal: AbortSignal.timeout(30000) });
          const bytes = Buffer.from(await answer.arrayBuffer());
          why = wrong(file, answer.status, bytes);
          if (answer.status === 200) got = hashOf(bytes);
        } catch (error) {
          why = `could not be read (${error.name})`;
        }
        if (why) found.push({ ...file, why, got });
      }
    }));
    say(`Reading ${n}: ${left.length} files, ${found.length} wrong.`);
    if (n === 1 && found.length) {
      first = [...found].sort(byPath);
      say(`Wrong at reading 1: ${first.length} of ${files.length} files.`);
      for (const { path, why } of first) say(`  ${path}: ${said(why)}`);
    }
    if (!found.length) break;
    left = found.map(({ path, hash }) => ({ path, hash }));
  }
  const still = new Set(found.map(({ path }) => path));
  const healed = first.filter(({ path }) => !still.has(path));
  if (healed.length) {
    const last = Math.min(n, tries);
    say(`Healed: ${healed.length} ${healed.length === 1 ? 'file was' : 'files were'} wrong at reading 1 and right by reading ${last}.`);
    for (const { path, why } of healed) say(`  ${path}: was ${said(why)}`);
  }
  return found.sort(byPath);
}

/** Whether every file still wrong is served as a newer commit of main has it: that commit's deployment has replaced it.
 *  `newer` is that commit's served files. A file the newer commit deleted counts only when it is missing. An empty
 *  or other copy that matches neither commit is never put down to a newer deployment. */
export function supersededBy(found, newer) {
  const hashes = new Map(newer.map(({ path, hash }) => [path, hash]));
  return found.length > 0 && found.every(({ path, why, got }) => (hashes.has(path) ? got === hashes.get(path) : why === 'answered 404'));
}

/** The whole check of a deployment: the commit checked out against the live site. Gives back the exit code.
 *  The report goes to `say`, and to the file named by `summary` when there is one (GitHub's step summary). */
export async function run(site, {
  git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 26 }),
  summary = process.env.GITHUB_STEP_SUMMARY,
  say: print = console.log,
  ...reading
} = {}) {
  const lines = [];
  const say = (line) => { print(line); lines.push(line); };
  const files = served(git('ls-tree', '-r', '-z', 'HEAD'));
  const found = await check(files, site, { ...reading, say });
  let code = 0;
  if (found.length) {
    say(`${found.length} of ${files.length} files on ${site} are not what was published:`);
    for (const { path, why } of found) say(`  ${path}: ${said(why)}`);
    // A check that runs after a newer deployment compares the live site with an older commit.
    // If every file still wrong is served exactly as main's newest commit has it, a newer deployment replaced it,
    // and that deployment's own check is the one that counts.
    let newer = null;
    let head = '';
    try {
      // Only a shallow copy, as GitHub's checkout makes, is fetched shallow: a person's full clone is left whole.
      const shallow = git('rev-parse', '--is-shallow-repository').trim() === 'true';
      git('fetch', '--quiet', ...(shallow ? ['--depth=1'] : []), 'origin', 'main');
      head = git('rev-parse', 'FETCH_HEAD').trim();
      newer = served(git('ls-tree', '-r', '-z', 'FETCH_HEAD'));
    } catch (error) {
      say(`Could not read main's newest commit (${String(error.message).split('\n')[0]}), so this counts as a failure.`);
    }
    if (newer && supersededBy(found, newer)) {
      say(`Superseded by a newer deployment: each file still wrong is served as main's newest commit, ${head}, has it. That deployment's own check counts. Not a failure.`);
    } else {
      say('If many are empty, publish the same commit again: that mended it on 13 December 2026.');
      code = 1;
    }
  } else {
    say(`All ${files.length} files on ${site} are what was published.`);
  }
  if (summary) appendFileSync(summary, `## Live site check\n\n\`\`\`\n${lines.join('\n')}\n\`\`\`\n`);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run((process.argv[2] || 'https://signalshopper.com').replace(/\/$/, ''));
}
