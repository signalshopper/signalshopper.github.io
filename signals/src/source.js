// Works out where a component should load its feed from.
//
// A component is pointed at a feed in one of two ways:
//   src="https://example.com/ranked?side={side}"      a feed address, used as it is
//   provider="acme"                             an id looked up in a provider list
// The provider list defaults to providers.json next to this project; `providers="..."` overrides it.

import { loadProviders, FeedError } from './feed.js';

export const DEFAULT_PROVIDERS_URL = new URL('../providers.json', import.meta.url).href;

const listCache = new Map();

function providerList(url) {
  if (!listCache.has(url)) {
    listCache.set(url, loadProviders(url).catch((error) => {
      listCache.delete(url);
      throw error;
    }));
  }
  return listCache.get(url);
}

/**
 * @param {HTMLElement} element the component
 * @param {'ranked'|'grid'|'profile'|'zones'|'trades'|'health'|'moves'|'notes'|'contracts'} kind which feed address to return
 * @returns {Promise<{template: string, base: string, name: string}>}
 */
export async function resolveSource(element, kind) {
  const src = element.getAttribute('src');
  if (src) return { template: src, base: document.baseURI, name: element.getAttribute('provider-name') || '' };

  const id = element.getAttribute('provider');
  if (!id) throw new FeedError('No feed chosen. Set a "provider" or a "src" on this element.');
  const listUrl = new URL(element.getAttribute('providers') || DEFAULT_PROVIDERS_URL, document.baseURI).href;
  const provider = (await providerList(listUrl)).find((p) => p.id === id);
  if (!provider) throw new FeedError(`There's no provider called "${id}" in the provider list.`);
  if (!provider[kind]) throw new FeedError(`${provider.name} doesn't offer this view.`);
  return { template: provider[kind], base: provider.base, name: provider.name };
}
