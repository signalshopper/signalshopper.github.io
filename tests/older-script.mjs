// What a script takes from another, and what is missing when one of the two is an older copy.
//
// A browser may keep a script of this site for ten minutes. For that long after a publish it can hold the older copy
// of one script and fetch the newer copy of another. A script that imports a name the other copy does not have is
// refused whole, and so is every script that imports it. tests/older-script.test.mjs reads a change of the site for
// such pairs with what is here.
//
// It reads a script's text and runs nothing: import and export statements that begin a line, as they are written
// here, in scripts and in a page's own <script type="module">, and const { name } = await import('...'). It does not
// read a file whose address is put together as it runs, nor which part of a whole module is used after
// "x = await import('...')". And it sees names alone: a function that keeps its name and hands over another shape is
// for a person to see, with old and new files drawn together.

import { posix } from 'node:path';

const NAME = '[A-Za-z_$][\\w$]*';

/** A script's text with its comments blank. A comment is known where it begins a line, and at a block's start. */
const bare = (text) => text.replace(/^([ \t]*)\/\*[\s\S]*?\*\//gm, '$1').replace(/^[ \t]*\/\/.*$/gm, '');

/** "a, b as c" -> [['a', 'a'], ['b', 'c']] */
const pairs = (list) => list.split(',').map((one) => one.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').trim()).filter(Boolean)
  .map((one) => { const [from, to = from] = one.split(/\s+as\s+/); return [from, to]; });

/** The file an address names, as a path in the site. Null for another site's. */
function place(address, from) {
  const plain = address.replace(/[?#].*$/, '');
  if (plain.startsWith('/') && !plain.startsWith('//')) return posix.normalize(plain.slice(1));
  return /^\.{1,2}\//.test(plain) ? posix.join(posix.dirname(from), plain) : null;
}

/** The scripts in a file: itself, or what stands in a page's own module scripts. */
const scripts = (path, text) => (path.endsWith('.html')
  ? [...text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b(?=[^>]*\btype=["']?module\b)(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((one) => one[1]).join('\n')
  : text);

/** What a file takes from others: [{ file, name }]. `name` is null where it only has the other run. */
export function takes(path, text) {
  const code = bare(scripts(path, text));
  const found = [];
  const add = (address, names) => {
    const file = place(address, path);
    if (file) for (const name of names.length ? names : [null]) found.push({ file, name });
  };
  for (const [, what, address] of code.matchAll(/^[ \t]*import\s*(?:([^'"();]*?)\s*from\s*)?['"]([^'"]+)['"]/gm)) {
    const names = [];
    const list = /\{([\s\S]*)\}/.exec(what ?? '');
    if (list) names.push(...pairs(list[1]).map(([from]) => from));
    const whole = new RegExp(`\\*\\s*as\\s+(${NAME})`).exec(what ?? '');
    if (whole) names.push(...[...code.matchAll(new RegExp(`(?<![\\w$.])${whole[1].replace(/\$/g, '\\$&')}\\.(${NAME})`, 'g'))].map((one) => one[1]));
    if (new RegExp(`^\\s*${NAME}\\s*(,|$)`).test(what ?? '')) names.push('default');
    add(address, [...new Set(names)]);
  }
  for (const [, list, address] of code.matchAll(/^[ \t]*export\s*(\{[^}]*\}|\*(?:\s*as\s+[\w$]+)?)\s*from\s*['"]([^'"]+)['"]/gm)) {
    add(address, list.startsWith('{') ? pairs(list.slice(1, -1)).map(([from]) => from) : []);
  }
  for (const [, list, address] of code.matchAll(/\{([^{}]*)\}\s*=\s*await\s+import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    add(address, list.split(',').map((one) => one.trim().split(/\s*[:=]\s*/)[0]).filter(Boolean));
  }
  return found;
}

/** The names a file gives, in a copy of the site: a Map of each path to its text. */
export function gives(site, path, seen = new Set()) {
  if (seen.has(path) || !site.has(path)) return new Set();
  seen.add(path);
  const code = bare(site.get(path));
  const names = new Set();
  for (const [, name] of code.matchAll(new RegExp(`^[ \\t]*export\\s+(?:async\\s+)?(?:function\\s*\\*?|class)\\s*(${NAME})`, 'gm'))) names.add(name);
  // const, let and var: the first name of each, and the names of a pattern.
  for (const [, name, list] of code.matchAll(new RegExp(`^[ \\t]*export\\s+(?:const|let|var)\\s+(?:(${NAME})|[{[]([^}\\]]*)[}\\]])`, 'gm'))) {
    for (const one of name ? [name] : list.split(',').map((part) => part.trim().split(/\s*=\s*/)[0].split(/\s*:\s*/).pop()).filter(Boolean)) names.add(one);
  }
  if (/^[ \t]*export\s+default\b/m.test(code)) names.add('default');
  for (const [, list] of code.matchAll(/^[ \t]*export\s*\{([^}]*)\}/gm)) for (const [, name] of pairs(list)) names.add(name);
  for (const [, name, address] of code.matchAll(/^[ \t]*export\s*\*\s*(?:as\s+([\w$]+)\s*)?from\s*['"]([^'"]+)['"]/gm)) {
    if (name) names.add(name);
    else for (const one of gives(site, place(address, path), seen)) if (one !== 'default') names.add(one);
  }
  return names;
}

const has = (site, { file, name }) => site.has(file) && (name === null || gives(site, file).has(name));

/** What a copy of the site takes from itself and does not find: the sentences, in order. */
export function broken(site) {
  const said = [];
  for (const [path, text] of site) {
    for (const one of takes(path, text)) if (!has(site, one)) said.push(one.name === null || !site.has(one.file) ? `${path} imports ${one.file}, which is not there` : `${path} needs ${one.name} from ${one.file}, which does not give it`);
  }
  return said;
}

/**
 * Each pair that breaks while a browser holds one of the two in the older copy. `older` and `newer` are the site
 * before the change and with it, each a Map of path to text. A file that only `newer` has is in no browser yet.
 */
export function apart(older, newer) {
  const said = new Set();
  for (const [path, text] of newer) {
    if (older.get(path) === text) continue;
    for (const one of takes(path, text)) {
      if (older.has(one.file) && has(newer, one) && !has(older, one)) said.add(`${path} starts to need ${one.name} from ${one.file}, and the published ${one.file} does not give it`);
    }
  }
  for (const [path, text] of older) {
    for (const one of takes(path, text)) {
      if (!has(older, one) || has(newer, one)) continue;
      said.add(newer.has(one.file)
        ? `${one.file} stops giving ${one.name}, and the published ${path} needs it`
        : `${one.file} is taken away, and the published ${path} imports it`);
    }
  }
  return [...said];
}
