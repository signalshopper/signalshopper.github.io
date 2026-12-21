// Where the sign-in page (/sign-in.html) sends a person once they are signed in.
//
// In this order: the page named in the address (?next=/a/path, which the header's "Sign in" link
// writes), the page kept across a trip to Google, the page the browser came from, My Signals.
// Only a path on this site is ever followed. Nobody is sent back to the front page: a person who
// signs in from there, or from nowhere, lands on My Signals.
//
// It is kept apart from sign-in.js so that it can be checked by itself, without signing in.

/** Where signing in leads when no other page is named: My Signals, which shows a signed-in person SignalShopper's own signals. */
export const AFTER = '/quantitative-signals/index.html';
const FRONT = ['/', '/index.html']; // the front page, by either of its addresses

/** `value` as a path on this site, or '' when it is not one, or is the page being read. */
export function sitePath(value, here = location) {
  if (!value) return '';
  try {
    const url = new URL(value, here.origin);
    if (url.origin !== here.origin || url.pathname === here.pathname) return '';
    // A path that begins with two slashes is this site's here, but a browser sent to it goes to another host.
    if (url.pathname.startsWith('//')) return '';
    return url.pathname + url.search + url.hash;
  } catch {
    return '';
  }
}

/** The path to go to: `asked` (the address's ?next), `remembered` (kept across Google), `referrer`, or My Signals. */
export function wayBack({ asked = '', remembered = '', referrer = '' } = {}, here = location) {
  const from = sitePath(referrer, here);
  const cameFrom = FRONT.includes(from.split(/[?#]/)[0]) ? '' : from;
  return sitePath(asked, here) || sitePath(remembered, here) || cameFrom || AFTER;
}
