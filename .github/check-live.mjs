// After a deployment: is each file on the live site the file that was published?
//   node .github/check-live.mjs [https://signalshopper.com]
//
// On 13 December 2026 a deployment said it had succeeded and the live site served many empty files.
// GitHub Pages serves this repository's files as they are, so each one is fetched as a reader would
// fetch it and its bytes are compared with the commit that is checked out. A file that differs is
// read again for a while, since a copy from before may still be held close to the reader.
// It only reads. The folder's name begins with a dot, so GitHub Pages does not serve it.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** The files of a commit that the site serves, from `git ls-tree -r -z`: not those that begin with a dot or an underscore. */
export function served(listing) {
  return listing.split('\0').filter(Boolean).map((row) => {
    const [about, path] = row.split('\t');
    return { path, hash: about.split(' ')[2] };
  }).filter(({ path }) => path !== 'CNAME' && !path.split('/').some((part) => /^[._]/.test(part)));
}

/** The name git gives a file's bytes. */
export function hashOf(bytes) {
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

/** What is wrong with a file as it was served, or '' when it is the file that was published. */
export function wrong(file, status, bytes) {
  if (status !== 200) return `answered ${status}`;
  if (hashOf(bytes) === file.hash) return '';
  return bytes.length === 0 ? 'EMPTY' : `not the published file (${bytes.length} bytes)`;
}

/** Read every file, then those that were wrong again, until none is or the tries run out. Gives back what is still wrong. */
export async function check(files, site, { get = fetch, tries = 13, wait = () => new Promise((go) => setTimeout(go, 60000)), say = console.log } = {}) {
  let left = files;
  let found = [];
  for (let n = 1; n <= tries; n += 1) {
    if (n > 1) await wait();
    found = [];
    const queue = [...left];
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const url = `${site}/${file.path.split('/').map(encodeURIComponent).join('/')}`;
        let why;
        try {
          const answer = await get(url, { signal: AbortSignal.timeout(30000) });
          why = wrong(file, answer.status, Buffer.from(await answer.arrayBuffer()));
        } catch (error) {
          why = `could not be read (${error.name})`;
        }
        if (why) found.push({ ...file, why });
      }
    }));
    say(`Reading ${n}: ${left.length} files, ${found.length} wrong.`);
    if (!found.length) return [];
    left = found.map(({ path, hash }) => ({ path, hash }));
  }
  return found.sort((a, b) => (a.path < b.path ? -1 : 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = (process.argv[2] || 'https://signalshopper.com').replace(/\/$/, '');
  const files = served(execFileSync('git', ['ls-tree', '-r', '-z', 'HEAD'], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  const found = await check(files, site);
  if (found.length) {
    console.log(`${found.length} of ${files.length} files on ${site} are not what was published:`);
    for (const { path, why } of found) console.log(`  ${path}: ${why}`);
    console.log('If many are empty, publish the same commit again: that mended it on 13 December 2026.');
    process.exitCode = 1;
  } else {
    console.log(`All ${files.length} files on ${site} are what was published.`);
  }
}
