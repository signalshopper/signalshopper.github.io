// The models page (docs/models.html): what each model is, drawn from the site's copy of the engine's registry
// (src/models.js) and, after it, the made-up models the sample providers name (src/models-made-up.js).
// Which models have an entry is src/models-shown.js: every model of the copy, and the made-up ones.
//
// A model's words are drawn as they are written there: no sentence is reworded, shortened, moved or added to.
// The page's own words are the labels below and the few in docs/models.html, and nothing else. It shows no figure
// from market data: it names models and papers. Everything is put in as text, never as HTML.
//
// Each entry's id is the model's key, so a card's model line links straight to it (modelAddress, src/model-line.js).

import { MODELS } from './models.js';
import { MADE_UP_MODELS, MADE_UP_ORDER, MADE_UP_NOTE } from './models-made-up.js';
import { SHOWN_ORDER } from './models-shown.js';

/** Every word of the page's own that this file draws: the labels of an entry, and the two heads of the side list. */
export const PAGE_WORDS = Object.freeze({
  kind: 'Kind',
  speeds: 'Speeds up',
  what: 'What it is',
  paper: 'Paper',
  authors: 'Authors',
  title: 'Title',
  year: 'Year',
  journal: 'Journal',
  link: 'Link',
  preprint: 'Preprint',
  source: 'Source',
  prices: 'What it prices',
  refuses: 'What it refuses',
  notFor: 'What it is not for',
  models: 'Models',
  madeUp: 'Made-up models',
});

/** The paper's fields in the order they are shown, each with its label. */
const PAPER_FIELDS = ['authors', 'title', 'year', 'journal', 'link', 'preprint'];

function make(tag, words = '', className = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (words !== '') node.textContent = words;
  return node;
}

/** An address as a link whose words are the address itself. Only an https address is ever a link. */
function address(words) {
  if (!/^https:\/\//.test(words)) return String(words);
  const link = make('a', words);
  link.href = words;
  return link;
}

/** A label and its fact on one line: "Kind: pricer". */
function fact(label, value) {
  const line = make('p', '', 'kind');
  line.append(`${label}: `, value);
  return line;
}

function paper(found) {
  const list = make('dl');
  for (const field of PAPER_FIELDS) {
    const value = found[field];
    if (value === undefined || value === null || value === '') continue;
    const said = make('dd');
    if (field === 'link' || field === 'preprint') said.append(address(value));
    else said.textContent = Array.isArray(value) ? value.join(', ') : String(value);
    list.append(make('dt', PAGE_WORDS[field]), said);
  }
  return list;
}

/**
 * One model's entry: a section whose id is the model's key. "madeUp" marks an invented model, with the note at
 * the head of its entry. "nameOf" gives { name, shown } for another model by its key, for the model an accelerator
 * speeds up. A field the model does not have is left out, with its heading.
 */
export function modelEntry(model, { madeUp = false, nameOf = () => ({ name: '', shown: false }) } = {}) {
  const section = make('section');
  section.setAttribute('id', model.id);
  section.append(make('h2', model.name));
  if (madeUp) {
    section.setAttribute('data-made-up', '');
    section.append(make('p', MADE_UP_NOTE, 'note warn'));
  }
  section.append(fact(PAGE_WORDS.kind, make('b', model.kind)));
  if (model.speeds) {
    // A link when the other model has an entry on the page, and its name as plain words when it has none.
    const other = nameOf(model.speeds);
    const link = make(other.shown ? 'a' : 'b', other.name || model.speeds);
    if (other.shown) link.href = `#${model.speeds}`;
    section.append(fact(PAGE_WORDS.speeds, link));
  }
  section.append(make('h3', PAGE_WORDS.what), ...[].concat(model.what ?? []).map((sentence) => make('p', sentence)));
  if (model.paper) section.append(make('h3', PAGE_WORDS.paper), paper(model.paper));
  else if (model.source) section.append(make('h3', PAGE_WORDS.source), make('p', model.source));
  if (model.prices) section.append(make('h3', PAGE_WORDS.prices), make('p', model.prices));
  if (model.refuses) section.append(make('h3', PAGE_WORDS.refuses), make('p', model.refuses));
  const notFor = [].concat(model.notFor ?? []);
  if (notFor.length) {
    const list = make('ul');
    list.append(...notFor.map((sentence) => make('li', sentence)));
    section.append(make('h3', PAGE_WORDS.notFor), list);
  }
  return section;
}

/**
 * Draw the page: every model of "order" into "list", then every made-up one, and a link to each in "nav" (the
 * side list), under whatever the page wrote there itself. "order" is the registry's models that the page shows.
 * It may be called again: what it drew before is replaced.
 */
export function drawModelsPage({ list, nav = null }, { models = MODELS, order = SHOWN_ORDER, madeUp = MADE_UP_MODELS, madeUpOrder = MADE_UP_ORDER } = {}) {
  const nameOf = (id) => ({ name: Object.hasOwn(models, id) ? models[id].name : '', shown: order.includes(id) });
  const groups = [
    { head: PAGE_WORDS.models, from: models, ids: [...order], madeUp: false },
    { head: PAGE_WORDS.madeUp, from: madeUp, ids: [...madeUpOrder], madeUp: true },
  ].filter((group) => group.ids.length);
  const entries = [];
  const links = [];
  for (const group of groups) {
    const head = make('p', group.head, 'group');
    head.setAttribute('data-drawn', '');
    links.push(head);
    for (const id of group.ids) {
      if (!Object.hasOwn(group.from, id)) throw new Error(`The models page has no entry for "${id}".`);
      entries.push(modelEntry(group.from[id], { madeUp: group.madeUp, nameOf }));
      const link = make('a', group.from[id].name);
      link.href = `#${id}`;
      link.setAttribute('data-drawn', '');
      links.push(link);
    }
  }
  list.replaceChildren(...entries);
  if (nav) {
    for (const old of nav.querySelectorAll('[data-drawn]')) old.remove();
    nav.append(...links);
  }
}
