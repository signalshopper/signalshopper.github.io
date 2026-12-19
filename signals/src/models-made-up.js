// The made-up models: the ones the sample providers name on their cards ("pricedBy", tools/make_demo_provider.py).
// They are invented, as the samples' numbers are, and each entry says so. They are here so that a visitor who is
// not signed in, and so sees the sample providers only, has a link from a card to the models page to try.
//
// Written by hand, in this workspace. The engine's own models are in src/models.js, which a tool makes from the
// engine's registry: nothing made-up is ever put in that file, and nothing of the engine's is put in this one.
// An entry has the registry's field names, with fewer fields: an invented model has no paper, prices nothing and
// refuses nothing. Every id starts "demo-", and every name is the name the sample feeds give (test/models-page.test.mjs).

const freeze = (value) => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

/** What the page says at the head of a made-up model's entry. */
export const MADE_UP_NOTE = 'Made-up. This model is invented, and so is every number on a card that names it.';

export const MADE_UP_ORDER = freeze(['demo-model', 'demo-model-second']);

export const MADE_UP_MODELS = freeze({
  'demo-model': {
    id: 'demo-model',
    kind: 'made-up',
    name: 'Demo model (made-up)',
    what: [
      'An invented model. No real model stands behind it.',
      'The sample provider "Demo pricing provider (made-up numbers)" names it on its cards.',
      'It is on this page so that the link from a card can be tried without signing in.',
    ],
    paper: null,
    source: 'Invented for the sample providers. No paper is its source.',
    notFor: ['Anything. Its numbers are made up by a script and are not market data.'],
  },
  'demo-model-second': {
    id: 'demo-model-second',
    kind: 'made-up',
    name: 'Second demo model (made-up)',
    what: [
      'A second invented model. No real model stands behind it.',
      'The sample provider "Second demo pricing provider (made-up numbers)" names it on its cards.',
      'It is on this page so that two models can be seen side by side on one symbol without signing in.',
    ],
    paper: null,
    source: 'Invented for the sample providers. No paper is its source.',
    notFor: ['Anything. Its numbers are made up by a script and are not market data.'],
  },
});
