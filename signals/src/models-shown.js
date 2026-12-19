// Which models the models page (docs/models.html) has an entry for. The page draws these and no others, and the
// model line on a card links to these and no others (KNOWN_MODELS, src/model-line.js), so a link always has an
// entry to land on.
//
// They are every model of the site's copy of the engine's registry (src/models.js), in the registry's order, and
// after them the made-up models the sample providers name.
//
// NOTHING IS LEFT OUT HERE. The page is about the models named on a card, and the copy holds those and no other:
// the tool that makes it (tools/take_models.py) does not copy a model that no card can name. So this file keeps
// no rule and no list of ids, and a model that is not in the copy has no entry, no link, and no word in any file
// that is served. A card that names such a model draws its name as plain words.

import { MODELS, ORDER } from './models.js';
import { MADE_UP_MODELS, MADE_UP_ORDER } from './models-made-up.js';

/** The engine's models on the page: every model of the copy, in the registry's order. */
export const SHOWN_ORDER = ORDER;

/** Every model the page has an entry for, by its key: the copy's, and the made-up ones. */
export const PAGE_MODELS = Object.freeze({
  ...Object.fromEntries(MADE_UP_ORDER.map((id) => [id, MADE_UP_MODELS[id]])),
  ...Object.fromEntries(SHOWN_ORDER.map((id) => [id, MODELS[id]])),
});
