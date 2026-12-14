import { theDesk } from './site-header.js';
import { DESK } from '/signals/src/desk-config.js';

const host = 'https://lab.signalshopper.com';
const message = document.querySelector('#message'), status = document.querySelector('#status');
const signin = document.querySelector('#signin'), retry = document.querySelector('#retry');
const params = new URLSearchParams(location.search), lab = new URL('/', host);
const symbol = params.get('symbol'), example = params.get('sl-example');
if (['SPY','QQQ'].includes(symbol)) lab.searchParams.set('symbol', symbol);
if (example && /^[a-zA-Z0-9.-]{1,120}$/.test(example)) lab.searchParams.set('sl-example',example);
if (/^#lab-0[1-9]$/.test(location.hash)) lab.hash = location.hash;
signin.href = '/sign-in.html?next=' + encodeURIComponent(location.pathname + lab.search + lab.hash);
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
function unavailable(text, signIn = false) {
  close();
  status.textContent = text;
  signin.hidden = !signIn;
  retry.hidden = signIn;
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
  }
});
async function openLab() {
  const attempt = ++version;
  pending?.abort();
  pending = new AbortController();
  const signal = pending.signal;
  if (!frame) {
    signin.hidden = retry.hidden = true;
    status.textContent = 'Opening your simulated workspace…';
  }
  try {
    if (!desk?.configured) throw Error();
    const user = await desk.who();
    const token = user && await desk.token();
    if (attempt !== version) return;
    if (!token) return unavailable('Sign in to explore SPY and QQQ charts, test saved rules and replay simulated trades.',true);
    if (frame && member !== user.id) { close(); return openLab(); }
    const response = await fetch(host + (frame ? '/access' : '/workspace'), {
      headers:{ Authorization:'Bearer '+token, apikey:DESK.key }, cache:'no-store',
      credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal
    });
    if (attempt !== version) return;
    if (response.status === 401 || response.status === 403)
      return unavailable('Sign in with a verified Signal Shopper account to use this simulated workspace.',true);
    if (!response.ok) throw Error();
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
    document.querySelector('main').append(frame);
    timer = setTimeout(() => unavailable('The workspace took too long to open. Please try again.'),15000);
  } catch {
    if (attempt === version) unavailable('Signal Lab is temporarily unavailable. Your saved work is still in this browser.');
  }
}
retry.onclick = openLab;
function accountChanged(){ close(); openLab(); }
addEventListener('signalshopper:sign-in', accountChanged);
addEventListener('storage', e => { if (e.key && e.key !== 'signalshopper.desk') return;
  if (!e.newValue) return accountChanged();
  desk?.who().then(user => { if (!frame || user?.id !== member) accountChanged(); }).catch(accountChanged); });
addEventListener('pagehide', close);
addEventListener('pageshow', e => { if (e.persisted) openLab(); });
setInterval(() => { if (frame && !frame.hidden) openLab(); }, 300000);
openLab();
