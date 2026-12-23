// The gate's address: where a view on another site's page asks for a provider's files with the account's page key
// (src/gate.js). The gate is a Worker of the workspace's (signalshopper-site/_keys-gate/README.md there). It is not
// deployed, and its address is the owner's to choose. Until it is written here, a view given a page's key asks
// nobody, and says that it could not read its signals.
//
// An https: address with no path, such as 'https://gate.example'. A test page on this very computer may name a gate
// on it in the view's `gate` attribute; anywhere else that attribute is not heard.

export const GATE = { url: '' };
