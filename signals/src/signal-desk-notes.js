// <signal-desk-notes symbol="SPY"></signal-desk-notes>
// A subscriber desk's own notes on one symbol: written by the people on the desk, read by that desk alone.
// Signed out, it is one line with a "Sign in" button, which leads to the site's sign-in page
// (`signIn` of desk-config.js) and back. Signed in, it is a box to write a note in and the
// desk's notes on the symbol, drawn by <signal-notes>. A note's writer, and the desk's lead, can take it down.
//
// The notes live in SignalShopper's Supabase project (desk-config.js, desk/schema.sql), and the database
// decides who sees what. This element is SignalShopper's own: it is not part of embed.js, because a
// sign-in form for SignalShopper does not belong on another site. Its own form is drawn only where no
// sign-in page is set, or where a desk has been stood in for a test or a demonstration.
//
// It fires "ss-desk" with { signedIn } each time that changes, so a page can make room for the notes.
// For a test or a demonstration, set `element.desk` to something shaped like createDesk()'s answer.

import { createDesk, draftProblem, readReturn, cleanReturn, DESK_LIMITS } from './desk.js';
import { DESK } from './desk-config.js';
import { signInAddress } from './source.js';
import './signal-notes.js';
import { BASE_CSS, el } from './styles.js';

const CSS = `
${BASE_CSS}
:host([off]) { display: none; }
.head { margin-bottom: 0; align-items: center; }
.say { color: var(--_muted); font-size: 13px; margin: 6px 0 0; max-width: 78ch; }
.say b { color: var(--_text); font-weight: 600; }
form { margin: 10px 0 0; display: flex; flex-direction: column; gap: 8px; }
.row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
label { font-size: 13px; color: var(--_muted); display: flex; flex-direction: column; gap: 3px; flex: 1 1 220px; min-width: 0; }
input, textarea, select {
  font: inherit; color: var(--_text); background: transparent;
  border: 1px solid var(--_line); border-radius: 8px; padding: 6px 10px; min-width: 0; width: 100%;
}
select { width: auto; max-width: 100%; background: var(--_bg); }
textarea { resize: vertical; min-height: 64px; line-height: 1.4; }
input::placeholder, textarea::placeholder { color: var(--_muted); opacity: 0.8; }
input:focus-visible, textarea:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
.btn {
  font: inherit; font-size: 13px; color: var(--_text); background: transparent; white-space: nowrap;
  border: 1px solid var(--_line); border-radius: 8px; padding: 5px 14px; cursor: pointer;
}
.btn:hover { background: var(--_soft); }
.btn.primary { background: var(--_text); color: var(--_bg); border-color: var(--_text); font-weight: 600; }
.btn.primary:hover { opacity: 0.88; }
.btn[disabled] { opacity: 0.6; cursor: progress; }
button.link { font: inherit; font-size: 13px; color: var(--_focus); background: transparent; border: 0; padding: 4px 0; cursor: pointer; white-space: nowrap; }
button.link:hover { text-decoration: underline; }
.title-in { flex: 1 1 220px; }
.or { color: var(--_muted); font-size: 13px; }
.said { font-size: 13px; min-height: 0; margin: 0; }
.said.bad { color: var(--_sell); }
.said.good { color: var(--_muted); }
.confirm { margin: 10px 0 0; padding: 8px 12px; border: 1px solid var(--_line); border-radius: 8px; background: var(--_soft); font-size: 13px; }
.confirm .row { margin-top: 6px; }
.notes { margin-top: 12px; border-top: 1px solid var(--_line); padding-top: 10px; }
@media (max-width: 640px) {
  :host { padding: 12px 12px; }
  /* Under 16px, a phone zooms the page in when a field is tapped. */
  input, textarea, select { font-size: 16px; }
}
`;

const SIGNED_OUT = 'Sign in to read and write notes that only your desk sees.';

export class SignalDeskNotes extends HTMLElement {
  static observedAttributes = ['symbol', 'theme'];

  #root = this.attachShadow({ mode: 'open' });
  #desk = createDesk(DESK);
  #who = null; // { id, email } once signed in
  #desks = []; // the desks that person is on
  #deskId = '';
  #mine = new Set(); // ids of the notes the signed-in person wrote
  #asking = false; // whether the sign-in form is open
  #stoodIn = false; // whether a desk was set from outside: it has no sign-in page, so the form is its way in
  #pending = null; // the note waiting on "Take it down" or "Keep it"
  #request = 0;
  #started = false;
  #wasIn = null;

  // The line every state shares.
  #sub = el('span', { class: 'sub' });
  #pick = el('select', { 'aria-label': 'Desk', hidden: '' });
  #open = el('button', { type: 'button', class: 'btn', text: 'Sign in' });
  #out = el('button', { type: 'button', class: 'link', text: 'Sign out', hidden: '' });

  // Signed out.
  #email = el('input', { type: 'email', name: 'email', autocomplete: 'username', required: '', spellcheck: 'false' });
  #password = el('input', { type: 'password', name: 'password', autocomplete: 'current-password', required: '' });
  #enter = el('button', { type: 'submit', class: 'btn primary', text: 'Sign in' });
  #signInSaid = el('p', { class: 'said bad', role: 'alert' });
  #google = el('button', { type: 'button', class: 'btn', text: 'Continue with Google' });
  #googleRow = el('div', { class: 'row', hidden: '' }, this.#google, el('span', { class: 'or', text: 'or use a password' }));
  #signIn = el('form', { hidden: '', novalidate: '' },
    el('p', { class: 'say', text: 'Notes your desk writes on a symbol. Only the people on your desk see them. Sign in with the email SignalShopper invited to your desk.' }),
    this.#googleRow,
    el('div', { class: 'row' }, el('label', { text: 'Email' }, this.#email), el('label', { text: 'Password' }, this.#password)),
    this.#signInSaid,
    el('div', { class: 'row' }, this.#enter, el('button', { type: 'button', class: 'btn', text: 'Cancel', 'data-cancel': '' })),
  );

  // Signed in, on no desk.
  #noDesk = el('p', { class: 'say', hidden: '' });

  // Signed in, on a desk.
  #text = el('textarea', { rows: '2', maxlength: String(DESK_LIMITS.text), 'aria-label': 'Your note' });
  #title = el('input', { type: 'text', class: 'title-in', maxlength: String(DESK_LIMITS.title), placeholder: 'Headline (optional)', 'aria-label': 'Headline, optional' });
  #lean = el('div', { class: 'seg', role: 'group', 'aria-label': 'Which way the note leans' },
    el('button', { type: 'button', 'data-side': '', 'aria-pressed': 'true', text: 'No lean' }),
    el('button', { type: 'button', 'data-side': 'buy', 'aria-pressed': 'false', text: 'Buying' }),
    el('button', { type: 'button', 'data-side': 'sell', 'aria-pressed': 'false', text: 'Selling' }),
  );
  #publish = el('button', { type: 'submit', class: 'btn primary', text: 'Publish to your desk' });
  #writeSaid = el('div', { class: 'said', 'aria-live': 'polite' });
  #loadSaid = el('div', { class: 'said bad', role: 'status' });
  #write = el('form', { hidden: '', novalidate: '' },
    this.#text,
    el('div', { class: 'row' }, this.#title, this.#lean, this.#publish),
    this.#writeSaid, this.#loadSaid,
  );
  #confirm = el('div', { class: 'confirm', role: 'alertdialog', 'aria-label': 'Take down a note', hidden: '' });
  #view = document.createElement('signal-notes');
  #notes = el('div', { class: 'notes', hidden: '' });

  constructor() {
    super();
    this.#view.setAttribute('bare', '');
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' }, el('h2', { class: 'title', text: 'Your desk’s notes' }), this.#sub, el('span', { class: 'grow' }), this.#pick, this.#open, this.#out),
      this.#signIn, this.#noDesk, this.#write, this.#confirm, this.#notes,
    );

    this.#open.addEventListener('click', () => {
      // The site has one place to sign in. The person is sent there, and comes back to this page.
      const page = this.#stoodIn ? '' : signInAddress();
      if (page) globalThis.location.assign(page);
      else this.#ask(true);
    });
    this.#signIn.querySelector('[data-cancel]').addEventListener('click', () => this.#ask(false));
    this.#signIn.addEventListener('submit', (event) => { event.preventDefault(); this.#enterNow(); });
    this.#google.addEventListener('click', () => this.#toGoogle());
    this.#out.addEventListener('click', () => this.#leave());
    this.#pick.addEventListener('change', () => { this.#deskId = this.#pick.value; this.#pending = null; this.#draw(); this.#load(); });
    this.#lean.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (button) for (const one of this.#lean.children) one.setAttribute('aria-pressed', String(one === button));
    });
    this.#write.addEventListener('submit', (event) => { event.preventDefault(); this.#publishNow(); });
    // Enter with Command or Control publishes, as it does in most places a person writes.
    this.#text.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); this.#publishNow(); }
    });
    this.#view.addEventListener('ss-remove', (event) => { this.#pending = event.detail.note; this.#say(''); this.#draw(); this.#confirm.querySelector('button')?.focus(); });
  }

  /** The link to the desk service. Set it to stand one in, for a test or a demonstration. */
  set desk(value) {
    this.#desk = value;
    this.#stoodIn = true;
    this.#who = null;
    this.#desks = [];
    if (this.isConnected) this.#start();
  }

  connectedCallback() {
    if (!this.#started) this.#start();
  }

  attributeChangedCallback(name, before, after) {
    if (before === after) return;
    if (name === 'theme') {
      if (after) this.#view.setAttribute('theme', after);
      else this.#view.removeAttribute('theme');
      return;
    }
    if (!this.#started) return;
    this.#pending = null;
    this.#draw();
    this.#load();
  }

  get #symbol() { return (this.getAttribute('symbol') || '').trim(); }
  get #at() { return this.#desks.find((desk) => desk.id === this.#deskId) || null; }

  async #start() {
    this.#started = true;
    this.toggleAttribute('off', !this.#desk?.configured);
    if (!this.#desk?.configured) return;
    // Read before anything waits: the page around this view rewrites its own address as it loads.
    const cameBackTo = location.href;
    this.#draw();
    try {
      this.#who = await this.#desk.who();
    } catch {
      this.#who = null;
    }
    if (!this.#who) await this.#fromGoogle(cameBackTo);
    if (this.#who) await this.#arrive();
    else this.#draw();
  }

  // Coming back from Google: trade what it sent for a session, and take its traces out of the address.
  async #fromGoogle(address) {
    if (typeof this.#desk.finishGoogle !== 'function') return;
    if (!readReturn(address)) return;
    this.#open.hidden = true;
    this.#sub.textContent = 'Signing you in…';
    try {
      const who = await this.#desk.finishGoogle(address);
      if (who) this.#who = who;
    } catch (error) {
      this.#asking = true;
      this.#signInSaid.textContent = error.message;
      this.#offerGoogle();
    }
    const clean = cleanReturn(location.href);
    if (clean !== location.href) history.replaceState(history.state, '', clean);
  }

  // The Google button shows only where the service has Google switched on.
  async #offerGoogle() {
    if (typeof this.#desk.ways !== 'function' || typeof this.#desk.googleAddress !== 'function') return;
    const ways = await this.#desk.ways();
    this.#googleRow.hidden = !ways.google;
  }

  async #toGoogle() {
    this.#google.disabled = true;
    this.#signInSaid.textContent = '';
    try {
      location.assign(await this.#desk.googleAddress(location.href));
    } catch {
      this.#signInSaid.textContent = 'Could not start the Google sign-in. Try again, or use a password.';
      this.#google.disabled = false;
    }
  }

  // Signed in: find the person's desks, then the notes.
  async #arrive() {
    try {
      this.#desks = await this.#desk.desks();
    } catch (error) {
      if (!this.#gone(error)) { this.#desks = []; this.#noDesk.textContent = error.message; }
    }
    if (!this.#desks.some((desk) => desk.id === this.#deskId)) this.#deskId = this.#desks[0]?.id || '';
    this.#draw();
    await this.#load();
  }

  // A refusal that means the session is over puts the sign-in form back, with the reason. True when it was one.
  #gone(error) {
    if (!error?.signedOut) return false;
    this.#who = null;
    this.#desks = [];
    this.#asking = true;
    this.#signInSaid.textContent = 'You were signed out. Sign in again.';
    this.#draw();
    return true;
  }

  async #load() {
    const desk = this.#at;
    const symbol = this.#symbol;
    const request = ++this.#request;
    // Old notes must never appear to describe the new desk or symbol while the read is pending.
    this.#notes.hidden = true;
    this.#loadSaid.replaceChildren();
    if (!this.#who || !desk || !symbol) return;
    try {
      const { feed, mine } = await this.#desk.notes(desk.id, symbol);
      if (request !== this.#request) return;
      this.#mine = new Set(mine);
      this.#view.setAttribute('seen-key', `desk:${desk.id}:${symbol}`);
      this.#view.setAttribute('empty-text', `Your desk has written nothing on ${symbol} yet.`);
      this.#view.canRemove = (note) => desk.role === 'lead' || this.#mine.has(note.id);
      this.#view.feed = feed;
      if (!this.#view.isConnected) this.#notes.append(this.#view);
      this.#notes.hidden = false;
    } catch (error) {
      if (request !== this.#request || this.#gone(error)) return;
      this.#problem(this.#loadSaid, `Notes unavailable for ${symbol} · Reload to check`, error);
    }
  }

  #ask(open) {
    this.#asking = open;
    this.#signInSaid.textContent = '';
    this.#draw();
    if (open) {
      this.#offerGoogle();
      this.#email.focus();
    } else this.#open.focus();
  }

  async #enterNow() {
    const email = this.#email.value.trim();
    const password = this.#password.value;
    if (!email || !password) {
      this.#signInSaid.textContent = 'Enter your email and your password.';
      return;
    }
    this.#enter.disabled = true;
    this.#signInSaid.textContent = '';
    try {
      this.#who = await this.#desk.signIn(email, password);
      this.#password.value = '';
      this.#asking = false;
      await this.#arrive();
    } catch (error) {
      this.#signInSaid.textContent = error.message;
    } finally {
      this.#enter.disabled = false;
    }
  }

  async #leave() {
    this.#request += 1;
    this.#who = null;
    this.#desks = [];
    this.#deskId = '';
    this.#pending = null;
    this.#asking = false;
    this.#notes.hidden = true;
    this.#say('');
    this.#draw();
    try { await this.#desk.signOut(); } catch { /* the browser has forgotten the session either way */ }
  }

  async #publishNow() {
    const desk = this.#at;
    const symbol = this.#symbol;
    if (!desk || !symbol || this.#publish.disabled) return;
    const side = this.#lean.querySelector('[aria-pressed="true"]')?.getAttribute('data-side') || '';
    const draft = { text: this.#text.value, title: this.#title.value, side };
    const problem = draftProblem(draft);
    if (problem) {
      this.#say(problem, 'bad');
      this.#text.focus();
      return;
    }
    this.#publish.disabled = true;
    this.#say('');
    try {
      await this.#desk.addNote(desk.id, symbol, draft);
      this.#text.value = '';
      this.#title.value = '';
      for (const one of this.#lean.children) one.setAttribute('aria-pressed', String(one.getAttribute('data-side') === ''));
      this.#say(`Published to ${desk.name}.`, 'good');
      await this.#load();
    } catch (error) {
      if (!this.#gone(error)) this.#problem(this.#writeSaid, `Publication unconfirmed for ${symbol} · Check your desk before retrying`, error);
    } finally {
      this.#publish.disabled = false;
    }
  }

  async #takeDown(note) {
    this.#pending = null;
    this.#draw();
    try {
      await this.#desk.removeNote(note.id);
      this.#say('The note is taken down.', 'good');
    } catch (error) {
      if (this.#gone(error)) return;
      this.#problem(this.#writeSaid, 'Removal unconfirmed · Check the notes below', error);
    }
    await this.#load();
  }

  #problem(target, heading, error) {
    target.className = 'said bad';
    target.replaceChildren(el('details', {}, el('summary', { text: heading }), el('span', { text: error.message })));
  }

  #say(words, tone = 'good') {
    this.#writeSaid.textContent = words;
    this.#writeSaid.className = `said ${tone}`;
    if (tone === 'bad') this.#writeSaid.setAttribute('role', 'alert');
    else this.#writeSaid.removeAttribute('role');
  }

  // Show the parts that fit where the reader stands: signed out, signed in on no desk, or on a desk.
  #draw() {
    const desk = this.#at;
    const symbol = this.#symbol;
    const inDesk = Boolean(this.#who && desk);

    this.#open.hidden = Boolean(this.#who) || this.#asking;
    this.#out.hidden = !this.#who;
    this.#signIn.hidden = Boolean(this.#who) || !this.#asking;
    this.#noDesk.hidden = !this.#who || Boolean(desk);
    this.#write.hidden = !inDesk || !symbol;
    if (!inDesk) this.#notes.hidden = true;

    if (!this.#who) this.#sub.textContent = this.#asking ? 'Private to your desk' : SIGNED_OUT;
    else if (!desk) this.#sub.textContent = '';
    else this.#sub.textContent = [desk.name, `writing as ${desk.displayName}`, 'only your desk sees these'].join(' · ');

    if (this.#who && !desk && !this.#noDesk.textContent) {
      this.#noDesk.replaceChildren('Signed in as ', el('b', { text: this.#who.email }), '. This account is not on a desk yet. SignalShopper adds it when your desk subscribes.');
    }
    if (!this.#who || desk) this.#noDesk.textContent = '';

    // A person on more than one desk picks which one they are reading and writing for.
    this.#pick.hidden = !inDesk || this.#desks.length < 2;
    if (!this.#pick.hidden) {
      this.#pick.replaceChildren(...this.#desks.map((one) => new Option(one.name, one.id)));
      this.#pick.value = desk.id;
    }

    this.#text.placeholder = symbol ? `Write a note on ${symbol} for your desk` : 'Write a note for your desk';

    const note = inDesk ? this.#pending : null;
    this.#confirm.hidden = !note;
    if (note) {
      const what = note.title ? `“${note.title}”` : `the note of ${new Date(Date.parse(note.at)).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
      const yes = el('button', { type: 'button', class: 'btn primary', text: 'Take it down' });
      const no = el('button', { type: 'button', class: 'btn', text: 'Keep it' });
      yes.addEventListener('click', () => this.#takeDown(note));
      no.addEventListener('click', () => { this.#pending = null; this.#draw(); });
      this.#confirm.replaceChildren(
        el('div', { text: `Take down ${what}? It goes for everyone on the desk and cannot be brought back.` }),
        el('div', { class: 'row' }, yes, no),
      );
    }

    if (inDesk !== this.#wasIn) {
      this.#wasIn = inDesk;
      this.dispatchEvent(new CustomEvent('ss-desk', { bubbles: true, composed: true, detail: { signedIn: inDesk } }));
    }
  }
}

if (!customElements.get('signal-desk-notes')) customElements.define('signal-desk-notes', SignalDeskNotes);
