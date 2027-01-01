import { theDesk } from './site-header.js';
import { DESK } from '/signals/src/desk-config.js';

const host = 'https://lab.signalshopper.com';
const message = document.querySelector('#message'), status = document.querySelector('#status');
const signin = document.querySelector('#signin'), retry = document.querySelector('#retry');
// For a few minutes after a publication a browser may still hold the page as it was, without this link. It then does without.
const back = document.querySelector('#back') || {};
const params = new URLSearchParams(location.search), lab = new URL('/', host);
const symbol = params.get('symbol'), example = params.get('sl-example');
if (['SPY','QQQ'].includes(symbol)) lab.searchParams.set('symbol', symbol);
if (example && /^[a-zA-Z0-9.-]{1,120}$/.test(example)) lab.searchParams.set('sl-example',example);
// A link to a view, as the Lab's "Copy link" writes it after the # and as the Lab reads it (v1): a symbol, a step, a kind of candle and the
// open panes, each from the Lab's own list and in the Lab's own order. Only such a text is handed on. It names no person and gives no access.
// The lists are a copy: the Lab's VIEW-LINK.md holds this very pattern, and says that this one is changed first.
const VIEW = /^#view=v1\/(?:SPY|QQQ)\/(?:1|5|15|30)m\/(?:candles|heikin-ashi)\/(?:none|(?=.)(?:volume(?:\+(?=.)|$))?(?:study\.(?:model-edge|rsi-14|macd|atr-14|option-premium|spread-cost|persistence|model-agreement)(?:\+(?=.)|$))?(?:option(?:\+(?=.)|$))?(?:book|quote)?)$/;
const asked = location.pathname + lab.search;
// What the address names after its # goes to the Lab, and the way back from signing in keeps it.
function handOn(hash) {
  lab.hash = hash;
  signin.href = '/sign-in.html?next=' + encodeURIComponent(asked + lab.hash);
}
// A mark of one of the Lab's tools, or a view. Any other text stays here.
const known = hash => /^#lab-0[1-9]$/.test(hash) || VIEW.test(hash) ? hash : '';
handOn(known(location.hash));
// A view is read once, as the Lab itself reads it: when the Lab stands open with it, it leaves the address and the way back. A
// reload, or the Lab opened again on this page, then shows what the reader has made of it since. A Lab that did not open keeps it.
function viewTaken() {
  if (!VIEW.test(lab.hash)) return;
  // The whole address, not its path: a path that begins with "//" would be read as another host, and refused.
  if (location.hash === lab.hash) history.replaceState(history.state, '', location.href.split('#')[0]);
  handOn('');
}
if (location.hostname === 'www.signalshopper.com') lab.searchParams.set('site','www');
const desk = await theDesk();
let frame, scope, pending, timer, version = 0, member;
function close() {
  version++;
  clearTimeout(timer);
  pending?.abort();
  frame?.remove();
  frame = scope = member = null;
  message.hidden = false;
}
// "Back to My Signals" is there for a person who is signed in and whom no sign-in and no second try may let in now.
function showUnavailable(text, signIn = false, wayBack = false) {
  close();
  status.textContent = text;
  signin.hidden = !signIn;
  retry.hidden = signIn;
  back.hidden = !wayBack;
}
window.addEventListener('message', event => {
  if (!frame || event.origin !== host || event.source !== frame.contentWindow) return;
  if (event.data === 'signal-lab-ready' && frame.hidden && frame.documentText) {
    event.source.postMessage({ type:'lab-document', html: frame.documentText, scope }, host);
    delete frame.documentText;
  } else if (event.data === 'signal-lab-mounted') {
    clearTimeout(timer);
    message.hidden = true;
    frame.hidden = false;
    viewTaken();
  }
});
async function openLab(fromRetry = false) {
  const attempt = ++version;
  pending?.abort();
  pending = new AbortController();
  const signal = pending.signal;
  // Hiding a focused Retry can leave focus on the body. Respect any subsequent focus change.
  let restore = fromRetry && document.activeElement === retry;
  if (restore) document.addEventListener('focusin', () => { restore = false; }, { once: true, signal });
  function unavailable(text, signIn, wayBack) {
    if (attempt !== version) return;
    showUnavailable(text, signIn, wayBack);
    if (restore && (document.activeElement === document.body || document.activeElement === retry)) {
      (signIn ? signin : retry).focus();
    }
  }
  if (!frame) {
    signin.hidden = retry.hidden = back.hidden = true;
    status.textContent = 'Opening your simulated workspace…';
  }
  try {
    if (!desk?.configured) throw Error();
    const user = await desk.who();
    const token = user && await desk.token();
    if (attempt !== version) return;
    if (!token) return unavailable('Signal Lab is for the SignalShopper team for now. Sign in with an account that is on the team.',true);
    if (frame && member !== user.id) { close(); return openLab(); }
    const response = await fetch(host + (frame ? '/access' : '/workspace'), {
      headers:{ Authorization:'Bearer '+token, apikey:DESK.key }, cache:'no-store',
      credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal
    });
    if (attempt !== version) return;
    // The Lab is for the team. A person who is signed in and is not on it is told so, and not to sign in once more.
    if (response.status === 403) {
      const said = await response.json().catch(() => null);
      if (attempt !== version) return;
      if (said?.only === 'team') return unavailable('Signal Lab is for the SignalShopper team for now. You are signed in, but this account is not on the team.',false,true);
    }
    if (response.status === 401 || response.status === 403)
      return unavailable('Sign in with a verified SignalShopper account to use this simulated workspace.',true);
    // The Lab answered, and not with the Lab: something is down there. The person's connection and account are not at fault.
    if (!response.ok) return unavailable('Signal Lab is down right now. That is on our side, not your connection or your account. Try again in a few minutes.',false,true);
    const data = await response.json();
    if (attempt !== version) return;
    if (!/^[a-f0-9]{64}$/.test(data.scope)) throw Error();
    if (frame && data.scope !== scope) { close(); return openLab(); }
    if (frame) return;
    if (!data.html?.startsWith('<!doctype html>')) throw Error();
    scope = data.scope;
    member = user.id;
    frame = document.createElement('iframe');
    frame.title = 'Signal Lab · simulated charts and trading';
    frame.hidden = true;
    frame.documentText = data.html;
    frame.src = lab.href;
    frame.referrerPolicy = 'no-referrer';
    frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox');
    // The Lab's "Copy link" may write to the clipboard, and that is all: the frame may not read it, and it is given no other feature.
    frame.setAttribute('allow','clipboard-write');
    document.querySelector('main').append(frame);
    timer = setTimeout(() => unavailable('Signal Lab timed out. Try again to open your workspace.'),15000);
  } catch {
    if (attempt === version) unavailable('Signal Lab unavailable. Check your connection and try again in this browser.');
  }
}
retry.onclick = () => openLab(true);
function accountChanged(){ close(); openLab(); }
addEventListener('signalshopper:sign-in', accountChanged);
addEventListener('storage', e => { if (e.key && e.key !== 'signalshopper.desk') return;
  if (!e.newValue) return accountChanged();
  desk?.who().then(user => { if (!frame || user?.id !== member) accountChanged(); }).catch(accountChanged); });
// What is put into the address of the open page: a view, or the mark of a tool. The Lab reads it in place, as it does by itself. The
// frame's address is replaced, so the back button gets no step more. Any other text leaves the Lab as it is, and what waited to be
// handed on waits no longer: the address does not name it now.
addEventListener('hashchange', () => {
  handOn(known(location.hash));
  if (!lab.hash) return;
  frame?.contentWindow?.location.replace(lab.href);
  if (frame && !frame.hidden) viewTaken();
});
addEventListener('pagehide', close);
addEventListener('pageshow', e => { if (e.persisted) openLab(); });
setInterval(() => { if (frame && !frame.hidden) openLab(); }, 300000);
openLab();
