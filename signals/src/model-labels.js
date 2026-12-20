// What a card calls one of SignalShopper's own models: a label and the word "model", as in "Alpha model".
//
// A feed says which model with a code, m1 to m99, and a page turns the code into words here and nowhere else.
// The labels an owner sets are handed to useModelLabels. Until they are, and for a model that has none, the
// label is a letter of the radio alphabet by the code's number: m1 is Alpha. A code past the letters, and
// anything that is not a code, is "Our model". A code that was asked for is never drawn.
//
// A label is the word a page uses for a model: it starts with a letter and is 20 characters at most. It is
// drawn as it is set: this file looks at a label's shape, and not at what it says. What a label may say is
// decided where a label is set, and not here.

/** The radio alphabet, without Delta: on a page about options that word has a meaning of its own. */
export const DEFAULT_LABELS = Object.freeze([
  'Alpha', 'Bravo', 'Charlie', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliett', 'Kilo', 'Lima', 'Mike', 'November',
  'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango', 'Uniform', 'Victor', 'Whiskey', 'X-ray', 'Yankee', 'Zulu',
]);

/** What a model is called when it has no label and no letter. */
export const NO_LABEL = 'Our model';

const CODE = /^m[1-9]\d?$/;
const LABEL = /^[a-z][a-z0-9 -]{0,19}$/i; // starts with a letter; 20 characters at most

/** Whether this is the code of one of SignalShopper's own models. */
export const isModelCode = (code) => typeof code === 'string' && CODE.test(code);

const letterOf = (code) => DEFAULT_LABELS[Number(code.slice(1)) - 1] ?? '';

let labels = new Map();

/**
 * Take the labels an owner set: a list of { code, label }, or null for none. True when they are in use.
 * They are used all together or not at all: two models that read the same would be worse than the letters. So a
 * list with a label that is no label, two that are the same, or the letter of a model that is not in the list,
 * is put aside, and every model has its letter.
 */
export function useModelLabels(rows) {
  labels = new Map();
  if (rows === null) return true;
  if (!Array.isArray(rows)) return false;
  const given = new Map();
  const taken = new Set();
  for (const row of rows) {
    const label = typeof row?.label === 'string' ? row.label.trim() : '';
    if (!isModelCode(row?.code) || given.has(row.code) || !LABEL.test(label) || /\bmodel$/i.test(label)) return false;
    if (taken.has(label.toLowerCase())) return false;
    given.set(row.code, label);
    taken.add(label.toLowerCase());
  }
  if (DEFAULT_LABELS.some((letter, at) => taken.has(letter.toLowerCase()) && !given.has(`m${at + 1}`))) return false;
  labels = given;
  return true;
}

/** A model's code in, what a card calls it out: "Alpha model", or "Our model" for one the pages do not know. */
export function modelWords(code) {
  const label = isModelCode(code) ? labels.get(code) || letterOf(code) : '';
  return label ? `${label} model` : NO_LABEL;
}

/**
 * A name as a feed gave it, and the feed's key for its model. Our own feeds give a code and the words "Our
 * model"; those words become the code's label. Any other name is another provider's and is drawn as given.
 */
export function labelFor(name, code) {
  const said = typeof name === 'string' ? name.trim() : name;
  return said === NO_LABEL && isModelCode(code) ? modelWords(code) : said;
}
