import { notice } from './email-notice.js';
import { ledger } from './email-ledger.js';
import { groupHistory, lastRequest, longest, nextRequest, progress, stamp, statuses, unconfirmed, watchUntil } from './notice-ui.js';
import { DELIVERY_SIGNALS, DELIVERY_TIMES, DELIVERY_ZONE, deliveryName, whenWords, dayLine, nextDelivery, timeWords } from '/signals/src/deliveries.js';
import { SIGN_IN_EVENT } from '/signals/src/desk.js';

function element(tag, ...children) {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
}
function button(label, click) {
  const node = element('button', label);
  node.type = 'button';
  node.addEventListener('click', () => { if (!node.disabled) click(node); });
  return node;
}
const check = () => Object.assign(element('input'), { type: 'checkbox' });
const part = (name, ...children) => Object.assign(element('section', ...children), { className:('mail-part ' + name).trim() });
const rows = (label, action) => Object.assign(element('div', element('span', label), action), { className:'mail-line' });
const clock = (time, seconds) => new Date(time).toLocaleString('en-US', {
  ...(new Date(time).toDateString() === new Date().toDateString() ? {} : { weekday:'short' }),
  hour:'numeric', minute:'2-digit', ...(seconds ? { second:'2-digit' } : {}),
});
// One quiet read at a time, this far apart, while a one-time request is on its way.
const EVERY = 20_000, LIMIT = 20_000;
// What stands behind the time of the last check. The dot stays on the line of the time when the words wrap.
const CHECKING = '\u00a0· Checks every 20 seconds', ENDED = '\u00a0· Automatic checks ended. Refresh status to check again.';
const guide = {
  'dealer-gamma':'See where dealer hedging could slow or amplify a price move.',
  'probability-zones':'Compare where the market and the model expect the stock to finish at expiration.',
  'normalized-profit':'Compare simulated returns across trades of different sizes.',
  'symbol-health':'Check how the model is performing against its usual range.',
  heatmap:'Compare pricing gaps across strikes and expirations.',
  'top-10':'Review the largest model and market price gaps on each side.',
  buys:'See the five contracts priced furthest below the model estimate.',
  sells:'See the five contracts priced furthest above the model estimate.'
};
// Said beside the schedule of an update for one symbol, and not of one that covers every symbol.
const ONE_SYMBOL='An update for one symbol is sent only when the latest run holds it.';
function localSlot(at,full=false){
  if(at==='update')return 'After evening publication';
  return nextDelivery(at).toLocaleString('en-US',{...(full?{weekday:'short',month:'short',day:'numeric'}:{}),
    hour:'numeric',minute:'2-digit',timeZoneName:'short'});
}
// When a saved choice is sent, in the reader's own time alone. "Weekdays" are New York's: where the reader's day is
// another by then, New York's time is said too, as in the list of times.
function savedSlot(at){
  if(at==='update')return 'After evening publication';
  const day=zone=>nextDelivery(at).toLocaleString('en-US',{weekday:'short',...zone});
  return day()===day({timeZone:DELIVERY_ZONE}) ? 'Weekdays, '+localSlot(at) : whenWords(at)+' · '+localSlot(at);
}

function timeline(choices) {
  const confirmed = choices.filter(item => item.confirmed);
  const {ticks, dots, update} = dayLine(confirmed);
  const chart = element('div');
  chart.className = 'email-times';
  for (const {place,label} of ticks) {
    const tick = element('span', label);
    tick.style.left = place * 100 + '%';
    chart.append(tick);
  }
  for (const {place,names,minute} of [...dots,update]) {
    if (!names.length) continue;
    const dot = element('b');
    const time = String(Math.floor(minute/60)).padStart(2,'0') + ':' + String(minute%60).padStart(2,'0');
    dot.title = (minute === update.minute ? 'Around ' : '') + time + ' · ' + names.join(', ');
    dot.style.left = place * 100 + '%';
    dot.setAttribute('aria-label', dot.title);
    chart.append(dot);
  }
  const note = update.names.length ? ' · Evening time is approximate' : '';
  return element('section',element('strong','Weekday schedule · local time' + note),chart);
}

export function mountEmail(root, desk) {
  const title = root.querySelector('summary');
  const body = root.querySelector('.email-body');
  const status = root.querySelector('[role=status]');
  let reader, state, current = '', busy = false, stale = false;
  let stopOffered = false;
  let writePending = false, checkDeadline;
  const timeout = new Error('Email request timed out');
  let revision = 0, invalidateLookup, verifying, afterVerification;

  // What the panel draws from the history alone. A check fills these again and leaves the rest of the panel,
  // an unfinished schedule or an open preview with it, as the reader had it.
  let parts = {}, drawn = null, unfinished = () => false;
  const shortcuts = [];
  let place = '', checked = 0, tried = 0, misses = 0, ahead = 0, asking = 0, reading = 0, poll, hold;
  const now = () => Date.now() + ahead;

  // The status line is announced from one place. Its words are shown beside the control they answer when that part
  // is drawn, and by the status line itself when it is not.
  function report(words,kind='info',where='') {
    place=where;
    if(status.textContent!==words || status.dataset.kind!==kind){
      status.dataset.kind=kind;
      status.textContent=words;
    }
    showReport();
  }
  function showReport() {
    for(const [name,node] of Object.entries(parts.said || {})){
      // Beside Send now, with no answer to give, stand the quiet words that name the steps under them: for as long as
      // the page follows the request, and no longer.
      const quiet = name==='once' && name!==place && parts.card?.dataset.checks==='checking';
      node.dataset.kind=quiet ? 'wait' : status.dataset.kind || 'info';
      node.textContent=quiet ? REQUESTED : name===place ? status.textContent : '';
      // The first words that stand there bring their room, and it stays when they go, so that the steps do too.
      if(name==='once' && node.textContent)parts.card.dataset.answered='yes';
    }
    if(parts.said?.[place] || (place==='progress' && parts.steps))status.dataset.placed='yes';
    else delete status.dataset.placed;
  }
  function said(name) {
    const node = element('p');
    node.className = 'mail-said';
    node.tabIndex = -1;
    parts.said[name] = node;
    return node;
  }
  // Nothing drawn is left to fill.
  function forget() {
    parts = {};
    drawn = null;
    unfinished = () => false;
    for (const shortcut of shortcuts) shortcut.hidden = true;
    rest();
  }

  // Nothing that arrives or leaves above moves what the reader is at: the control just pressed, else the one with the
  // keyboard, else Send now, the steps or what follows them. Note where that is in the window, draw, and scroll by the
  // difference before the browser paints. Where no scroll is left, the panel's first part keeps the height it had.
  let held;
  // A part that is not drawn has no place. Its measured top would be 0, as if it stood at the window's edge.
  const box = node => node?.getClientRects?.().length ? node.getBoundingClientRect() : undefined;
  function steady(draw) {
    if (root.hidden) {
      draw();
      return arrive();
    }
    const focus = document.activeElement;
    const inside = root.open ? [held,() => body.contains?.(focus) ? focus : null,() => parts.send,() => parts.steps,
      () => body.querySelector('fieldset'),() => parts.recent] : [];
    const spots = inside.map(find => ({find, y:() => box(find?.())?.top})).filter(({y}) => y() >= 0 && y() < globalThis.innerHeight);
    // Scrolled past the panel's title, with none of those in sight: the page below it.
    if (box(root)?.top < 0 && box(root).bottom < globalThis.innerHeight) spots.push({y:() => box(root).bottom});
    for (const spot of spots) spot.was = spot.y();
    draw();
    const spot = root.hidden ? null : spots.find(({y}) => y() !== undefined);
    const moved = spot ? spot.y() - spot.was : 0;
    if (Math.abs(moved) < .5) return;
    const from = globalThis.scrollY;
    globalThis.scrollBy({top:moved,behavior:'instant'});
    const left = moved - (globalThis.scrollY - from);
    if (left <= -1 && parts.card?.contains(spot.find?.())) parts.top.style.minHeight = parts.top.offsetHeight - left + 'px';
  }

  // A link to this part, such as the one at the foot of an email, opens it and gives its title the keyboard. The part is
  // shown only once the settings are read, so this waits for that. A reader who is at something else by then, past it or
  // on a control, is left there. The links of the site's header stand over the part: for a reader at one of those it opens,
  // the keyboard stays where it is, and the next Tabs lead here. Pressed on the page itself, the link is followed at once.
  const linked = () => location.hash === '#' + root.id;
  const free = () => !document.activeElement || document.activeElement === document.body;
  const past = () => box(title)?.top < 0;
  let awaited = linked();
  function arrive(pressed) {
    if (!awaited || root.hidden) return;
    awaited = false;
    if (!pressed && (past() || !(free() || document.activeElement.closest('.site-header')))) return;
    root.open = true;
    if (!pressed && !free()) return;
    title.focus();
    // While the page is still loading, Safari's engine goes to the part by itself, and takes the keyboard off the title for that.
    if (document.readyState !== 'complete') globalThis.addEventListener('load', () => setTimeout(() => {
      if (free() && !past()) title.focus({preventScroll:true});
    }), {once:true});
  }
  globalThis.addEventListener('hashchange', () => {
    awaited = linked();
    arrive(true);
  });

  const buttons = () => Array.from(body.querySelectorAll('button'));
  // What stands for a pressed control once the panel is drawn again: its row of the schedule, or the control of the same
  // name. When the panel has nothing else left to press, the one way on.
  function standIn(pressed) {
    const row = pressed.closest?.('.mail-line'), name = pressed.textContent;
    const same = () => row ? Array.from(body.querySelectorAll('.mail-line')) : buttons().filter(node => node.textContent === name);
    const n = same().indexOf(row || pressed);
    return () => same()[n] || (parts.stop ? null : buttons().at(-1));
  }
  for (const card of document.querySelectorAll('.signal-card[data-card]')) {
    const id = card.dataset.card;
    const key = ({'five-buys':'buys','five-sells':'sells'})[id] || id;
    if (!Object.hasOwn(DELIVERY_SIGNALS,key)) continue;
    const shortcut = button('Schedule email', () => {
      if (busy || stale || verifying || !state?.ready || !current) return;
      root.open = true;
      if(body.querySelector('[data-editing]'))render();
      const select = body.querySelector('select');
      body.querySelector('[data-mail-symbol]').value = current;
      select.value = key;
      select.dispatchEvent(new Event('change'));
      select.focus();
      body.querySelector('fieldset').scrollIntoView({block:'start'});
    });
    shortcut.setAttribute('aria-label','Schedule email for ' + DELIVERY_SIGNALS[key].title);
    shortcut.className = 'schedule-email';
    shortcut.hidden = true;
    card.querySelector('.signal-body').append(shortcut);
    shortcuts.push(shortcut);
  }

  function conceal() {
    root.hidden = true;
    for (const control of body.querySelectorAll('button,input,select')) control.disabled = true;
    body.replaceChildren();
    forget();
    report('');
    title.textContent = 'Email updates';
  }

  // Storage notifications can be unrelated. Keep detached controls for the same
  // reader on this page so a check doesn't erase an unfinished schedule.
  function keepPanel() {
    const nodes = Array.from(body.childNodes || body.children);
    const controls = Array.from(body.querySelectorAll('button,input,select'), node => [node,node.disabled]);
    const focused = controls.find(([node]) => node === document.activeElement)?.[0];
    const links = shortcuts.map(node => [node,node.hidden]);
    const hidden = root.hidden, heading = title.textContent, symbol = current;
    const words = status.textContent, kind = status.dataset.kind, where = place;
    const kept = [parts,drawn,unfinished];
    return () => {
      if (symbol !== current) return checkAgain('Email settings not confirmed. Check again.');
      body.replaceChildren(...nodes);
      for (const [node,disabled] of controls) node.disabled = disabled;
      for (const [node,wasHidden] of links) node.hidden = wasHidden;
      title.textContent = heading;
      [parts,drawn,unfinished] = kept;
      report(words,kind,where);
      root.hidden = hidden;
      watch();
      if (focused && !hidden && document.activeElement === document.body) focused.focus({preventScroll:true});
    };
  }

  async function changed(reason) {
    if (stale) return;
    const turn = ++revision;
    if (!reader) {
      invalidateLookup?.();
      return;
    }
    // Hide the panel immediately. Only the latest check may restore it.
    if (reason === 'restore' || reason === 'retry') afterVerification = null;
    else if (!verifying && !busy && !writePending) afterVerification = keepPanel();
    conceal();
    verifying?.cancel();
    const expires = Date.now() + 20_000;
    let timer;
    const deadline = new Promise((_, reject) => {
      const cancel = () => reject(timeout);
      verifying = { cancel, resume() { if (Date.now() >= expires) cancel(); } };
      if (typeof setTimeout === 'function') timer = setTimeout(cancel, 20_000);
    });
    let who;
    try {
      who = await Promise.race([desk.who(),deadline]);
      if (Date.now() >= expires) throw timeout;
    } catch (error) {
      if (turn !== revision) return;
      if (error === timeout || Date.now() >= expires) {
        // The reader remains unknown. Check identity again before restoring any controls.
        afterVerification = null;
        root.hidden = false;
        report('Status check timed out. Email settings not confirmed. Check again.', 'review');
        forget();
        body.replaceChildren(button('Check again', () => changed('retry')));
        return;
      }
    } finally {
      if (timer !== undefined && typeof clearTimeout === 'function') clearTimeout(timer);
    }
    if (turn !== revision) return;
    verifying = null;
    const restore = afterVerification;
    afterVerification = null;
    if (reader !== who?.id) {
      stale = true;
      conceal();
      location.reload();
      return;
    }
    if (busy) {
      root.hidden = false;
      report('Waiting for confirmation.', 'review');
    } else if (reason === 'retry') {
      state = null;
      stopOffered = false;
      act();
    } else if (restore) restore();
    else checkAgain('Email settings not confirmed. Check again.');
  }
  for (const event of ['storage', SIGN_IN_EVENT]) globalThis.addEventListener(event, changed);

  // Discard sensitive history on tab switches, restoration and account change.
  function closeLedger(){
    const section=body.querySelector('.mail-ledger');
    if(section){section.open=false;section.querySelector('.mail-list').replaceChildren();}
  }
  // A suspended tab may resume before its timer callback gets a turn.
  function resume() {
    checkDeadline?.();
    verifying?.resume();
    // Times may have passed while the tab was away: a hold may be over, or a receipt overdue.
    if (state && !busy && !stale && !verifying) steady(drawHistory);
    watch();
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden){closeLedger();rest();}else resume();});
  globalThis.addEventListener('focus',resume);
  globalThis.addEventListener('pageshow',event=>{
    resume();
    if (event?.persisted !== false) return changed('restore');
  });
  globalThis.addEventListener('pagehide',closeLedger);

  // Only a known, final status proves a job can no longer send. Any other value,
  // including one this page doesn't recognise, counts as still outstanding.
  const final = new Set(Object.keys(statuses).filter(key => !['queued','retry','sending'].includes(key)));
  const pending = history => history.some(h => typeof h.status !== 'string' || !final.has(h.status));
  const STOP = 'Unsubscribe and cancel pending emails';
  const unsubscribe = () => button(STOP,
    pressed => act('stop', {}, 'No saved choices or pending emails shown.', {pressed,where:'stop'}));
  const refreshStatus = () => button('Refresh status', pressed => act('state', {}, '', {pressed}));

  // Ids are passed back exactly as received. Compare them as text so 7 and '7' can't
  // name different rows.
  const key = id => (typeof id === 'string' && id) || (typeof id === 'number' && Number.isFinite(id)) ? String(id) : null;

  // Show what can be read. Lock down only when a row can't be read or a choice
  // can't be named, since Remove could then act on the wrong row.
  function identifiable(next) {
    if (!Array.isArray(next.history) || !next.history.every(row => row && typeof row === 'object')) return false;
    if (!Array.isArray(next.choices)) return false;
    const ids = new Set();
    for (const choice of next.choices) {
      const id = key(choice?.id);
      if (id === null || ids.has(id)) return false;
      ids.add(id);
    }
    return true;
  }

  // The removed id must be gone and nothing new may appear. Other choices may
  // also be gone (another tab, or the server tidying up).
  function matchesRemoval(next, id) {
    const before = new Set(state.choices.map(choice => key(choice.id)));
    const after = next.choices.map(choice => key(choice.id));
    return before.has(key(id)) && !after.includes(key(id)) && after.every(item => before.has(item));
  }
  const stopped = next => next.saved === 0 && !next.choices.length && !pending(next.history);

  function recover(message = 'Email settings not confirmed. Refresh status before retrying.') {
    if (verifying) { afterVerification = () => recover(message); return; }
    state = null;
    stopOffered = true;
    steady(() => {
      root.hidden = false;
      title.textContent = 'Email updates · Status uncertain';
      forget();
      report(message, 'review');
      body.replaceChildren(unsubscribe(), refreshStatus());
    });
  }

  function checkAgain(message) {
    if (verifying) { afterVerification = () => checkAgain(message); return; }
    state = null;
    stopOffered = false;
    steady(() => {
      root.hidden = false;
      title.textContent = 'Email updates · status unavailable';
      forget();
      report(message, 'review');
      body.replaceChildren(button('Check again', pressed => act('state', {}, '', {pressed})));
    });
  }

  const complete = next => next && ['enabled','ready','allowed'].every(name => typeof next[name] === 'boolean') && Number.isInteger(next.saved);
  // Everything the panel is drawn from except the history. The day is in it, for the next weekday slots shown.
  const access = one => JSON.stringify([one.allowed,one.enabled,one.ready,one.owner===true]);
  const settings = one => JSON.stringify([access(one),one.saved,one.canEdit,one.choices,current,new Date().toDateString()]);
  function took(next) {
    state = next;
    checked = tried = Date.now();
    misses = 0;
    // The database's clock is at or past every time it wrote. Follow it when this device's is behind.
    for (const row of next.history) for (const time of [row.count===0 && row.due,row.accepted_at,row.delivered_at]) {
      const lead = Date.parse(time) - checked;
      if (lead > ahead) ahead = lead;
    }
  }

  // After a one-time request the status is read again by itself: one quiet read every 20 seconds, for the request's
  // 15 minutes or until its outcome is final, and none while the tab is hidden or anything else is being asked.
  function rest() {
    if (typeof clearTimeout !== 'function') return;
    clearTimeout(poll);
    clearTimeout(hold);
    poll = hold = undefined;
  }
  function watched() {
    const until = state && parts.steps ? watchUntil(lastRequest(state.history,now())) : 0;
    return misses < 3 && until > tried + ahead ? until : 0;
  }
  function watch() {
    if (typeof setTimeout !== 'function') return;
    rest();
    if (!state || !parts.steps || busy || stale || verifying || document.hidden) return;
    const next = nextRequest(state.history,now());
    if (next) hold = setTimeout(() => { hold = undefined; steady(drawHistory); watch(); }, Math.min(next - now(), 2_000_000_000));
    const until = watched();
    if (until && !reading) poll = setTimeout(look, Math.max(0, Math.min(tried + EVERY, until - ahead) - Date.now()));
  }
  async function look() {
    poll = undefined;
    if (!watched() || reading || busy || stale || verifying || writePending || document.hidden) return;
    const turn = revision, mine = ++asking, began = Date.now();
    reading = mine;
    let next, timer;
    try {
      next = await Promise.race([desk.deliveryEmail(reader, 'state', {}),
        new Promise((_, reject) => { timer = setTimeout(() => reject(timeout), LIMIT); })]);
    } catch { /* counted below */ } finally {
      clearTimeout(timer);
      if (reading === mine) reading = 0;
    }
    // Anything asked, pressed or signed out since then has the last word.
    if (turn !== revision || mine !== asking || busy || stale || verifying || !state || !parts.steps) return watch();
    if (Date.now() - began >= LIMIT || !complete(next) || !identifiable(next)) {
      tried = Date.now();
      misses++;
      steady(drawHistory);
      return watch();
    }
    const before = shown();
    const same = settings(next) === drawn;
    const keep = same || (unfinished() && access(next) === access(state));
    steady(() => {
      took(keep && !same ? {...state,history:next.history} : next);
      announce(before);
      if (keep) drawHistory();
      else render();
    });
    watch();
  }
  const heading = (at = now()) => {
    const row = state && lastRequest(state.history,at);
    return row ? row.due + progress(row,at).title : '';
  };
  // What the reader was last shown: the request as it stood at the last check, before time alone could change it.
  const shown = () => heading(checked + ahead);
  function announce(before) {
    if (state.ready && current && heading() && heading() !== before) tell(lastRequest(state.history,now()));
  }
  function tell(row) {
    const {title:words,detail,problem} = progress(row,now());
    report(words + '. ' + detail, problem ? 'review' : 'info', 'progress');
  }

  async function act(action = 'state', data = {}, message = '', {pressed,where=''} = {}) {
    const writing = action !== 'state';
    // Even a successful read started during a write can predate that change.
    const duringWrite = writePending;
    if (busy || stale || verifying || (writing && duringWrite)) return;
    const turn = revision;
    busy = true;
    asking++;
    rest();
    const focused = pressed && document.activeElement === pressed;
    held = pressed && standIn(pressed);
    // Every control waits, and only the pressed one shows it. A tick box that is disabled is drawn grey whatever the
    // styles say, so its label is made inert instead, where the browser can.
    const release = Array.from(body.querySelectorAll('button,input,select')).filter(node => !node.disabled).map(node => {
      const label = node.closest?.('label'), [one,how] = label && 'inert' in label ? [label,'inert'] : [node,'disabled'];
      one[how] = true;
      node.dataset.waits = 'yes';
      return () => {
        one[how] = false;
        delete node.dataset.waits;
      };
    });
    if (pressed) pressed.dataset.busy = 'yes';
    body.setAttribute('aria-busy','true');
    const cancelling = action === 'stop' || action === 'remove';
    const titled = title.textContent;
    // The press is answered in the same moment, before the database is. Amber is for what takes something away.
    if (writing) steady(() => {
      title.textContent = 'Email updates · ' + (action === 'now' ? 'Requesting' : 'Change pending');
      report('Waiting for confirmation.', cancelling ? 'review' : 'wait', where);
      if (action === 'now') drawRequest(unconfirmed);
    });
    const expires = Date.now() + 20_000;
    let timer;
    try {
      const deadline = new Promise((_, reject) => {
        const expire = () => reject(timeout);
        checkDeadline = () => { if (Date.now() >= expires) expire(); };
        if (!reader) invalidateLookup = () => { conceal(); reject(new Error('Reader changed')); };
        if (typeof setTimeout === 'function') timer = setTimeout(expire, 20_000);
      });
      if (!reader) {
        conceal();
        const who = await Promise.race([desk.who(), deadline]);
        if (turn !== revision) return checkAgain('Email settings not confirmed. Check again.');
        if (Date.now() >= expires) throw timeout;
        reader = who?.id;
      }
      if (!reader) { root.hidden=true; return; }
      let work = desk.deliveryEmail(reader, action, data);
      if (writing) {
        writePending = true;
        // A UI timeout doesn't cancel the underlying change. Settlement only
        // permits the next manual status check to restore normal controls.
        work = Promise.resolve(work).finally(() => { writePending = false; });
      }
      let next = await Promise.race([work, deadline]);
      if (stale) return;
      if (Date.now() >= expires) throw timeout;
      if (turn !== revision) return checkAgain('Email settings not confirmed. Check again.');
      if (duringWrite) return checkAgain('The previous request was still pending when this check began. Its outcome is not confirmed. Check again later.');
      if (!next || (cancelling && next.limited) || (!next.limited && !complete(next))) throw new Error('Email settings incomplete');
      const {limited} = next;
      if (limited) {
        // No request was made, so the page stops saying that one is on its way: the title is as it was before the press, and
        // no step is lit. The four keep their room until the status is read.
        steady(() => {
          title.textContent = titled;
          report(onHold,'review',where);
          if (action === 'now') drawRequest(refused);
        });
        // While the page knows of the request that holds Send now, it answers a press by itself. So this one it doesn't
        // know: an earlier press whose answer was lost, or one made elsewhere. The refusal doesn't name it. Read it, and
        // show its steps. Without an answer to that read the refusal still stands.
        next = await Promise.race([desk.deliveryEmail(reader, 'state', {}), deadline]).catch(() => null);
        if (stale) return;
        if (turn !== revision) return checkAgain('Email settings not confirmed. Check again.');
      }
      steady(() => {
        if (limited) {
          if (complete(next) && identifiable(next)) took(next);
        } else {
          if (!identifiable(next) || (action === 'remove' && !matchesRemoval(next, data.id))) return recover();
          const before = shown();
          took(next);
          if (action === 'stop' && !stopped(next)) report('Change not confirmed. Refresh status before retrying.', 'review', where);
          else if (action === 'remove' && pending(next.history)) report('Choice no longer listed. Emails still pending or of unknown status may include it. Unsubscribe cancels pending emails.', 'review', where);
          else report(message,'info',where);
          if (pressed && !writing) announce(before);
        }
        // The same settings: keep every control as it was, and fill in what the history says.
        if ((action === 'state' || action === 'now') && settings(state) === drawn) {
          for (const one of release) one();
          drawHistory();
        } else render();
      });
    } catch (error) {
      if (stale) return;
      const timedOut = error === timeout || Date.now() >= expires;
      if (duringWrite) return checkAgain((timedOut ? 'Status check timed out. ' : '') +
        'The previous request is not confirmed. Check again later.');
      if (timedOut && !writing && stopOffered) return recover('Status check timed out. Email settings not confirmed. Refresh status to check again.');
      const scope={now:'One-time request',stop:'Unsubscribe',remove:'Removal',replace:'Schedule change',subscribe:'Subscription'}[action] || 'Email settings';
      if (timedOut && writing) return checkAgain(scope+' not confirmed. The wait timed out. The request may still finish. Check again later.');
      checkAgain(timedOut ? 'Status check timed out. Email settings not confirmed. Check again.'
        : scope+' not confirmed. Check again before retrying.');
    } finally {
      invalidateLookup = null;
      checkDeadline = null;
      if (timer !== undefined && typeof clearTimeout === 'function') clearTimeout(timer);
      busy = false;
      body.removeAttribute('aria-busy');
      if (pressed) delete pressed.dataset.busy;
      // A disabled button drops the keyboard's place. Give it back. When the button has gone, its answer has the place:
      // never another control, which a second press of the same key would set off.
      if (focused && !root.hidden && (!document.activeElement || document.activeElement === document.body))
        (buttons().includes(pressed) ? pressed : parts.said?.[where] || held() || title).focus({preventScroll:true});
      held = null;
      watch();
    }
  }

  // Refill a list of details in place, so one the reader has opened stays open and keeps the keyboard's place. An entry
  // with nothing more to say is a line and does not open.
  function refill(box, kept, entries, before = [], after = []) {
    const nodes = entries.map(([name,label,...content]) => {
      if (!content.length) {
        if (!kept.has(name)) kept.set(name,{node:Object.assign(element('p'),{className:'mail-one'})});
        const {node} = kept.get(name);
        if (node.textContent !== label) node.textContent = label;
        return node;
      }
      if (!kept.has(name)) {
        const line = element('summary'), inside = element('div');
        kept.set(name,{line,inside,node:element('details',line,inside)});
      }
      const {node,line,inside} = kept.get(name);
      if (line.textContent !== label) line.textContent = label;
      if (inside.textContent !== content.map(one => one.textContent).join('')) inside.replaceChildren(...content);
      return node;
    });
    const all = [...before,...nodes,...after];
    const old = Array.from(box.childNodes || box.children);
    if (old.length !== all.length || all.some((node,n) => node !== old[n])) box.replaceChildren(...all);
  }

  function drawHistory() {
    if (!parts.stop) return;
    const {allowed, enabled, ready, saved, choices, history} = state;
    const count = choices.filter(c => c.confirmed).length;
    const groups=groupHistory(history,now());
    const review=groups.reduce((n,g)=>g.problem?n+g.rows.length:n,0);
    const outstanding = pending(history);
    const noChoices = !saved && !choices.length;
    const minimal = !state.owner && !allowed && !saved;
    const latest = lastRequest(history,now()), waiting = watched();
    // What the status line says of a request stays true, also when only time has passed. "Progress updates below." is
    // true while the page follows it. After that, or with no steps drawn, the line says where the request is.
    if (place === 'progress' || (latest && !waiting && status.textContent === REQUESTED)) {
      if (latest && !minimal) tell(latest);
      else report('');
    }
    // For the title only: on its way until its outcome is final or the page has stopped checking it.
    const coming = latest && (pending([latest]) || waiting);
    root.hidden = !state.owner && !allowed && noChoices && !outstanding && !status.textContent;
    let summary = 'Saved choices';
    if (noChoices) summary = outstanding || coming ? 'Email pending' : 'Off';
    else if (!minimal && !enabled) summary = 'Paused';
    else if (!minimal && count) summary = count + ' scheduled';
    title.textContent = 'Email updates · ' + summary +
      (!noChoices && coming ? ' · Email pending' : '') +
      (enabled && !ready ? ' · Requests unavailable' : '') + (review && !minimal ? ' · '+review+' to review' : '');
    stopOffered = !noChoices || outstanding;
    if (stopOffered !== parts.stopShown) {
      parts.stopShown = stopOffered;
      parts.stop.replaceChildren(...(stopOffered ? [unsubscribe()] : []));
    }
    if (minimal) return;

    // A failure is said once: the steps carry their own request's, and this box every other.
    const issues=groupHistory(history.filter(row => !parts.steps || row!==latest),now()).filter(g=>g.problem);
    parts.review.hidden = !issues.length;
    refill(parts.review, parts.issues, issues.map(issue => [issue.scope+' '+issue.title,
      issue.scope+' · '+issue.title+(issue.rows.length>1?' × '+issue.rows.length:''),
      element('p',issue.detail),...issue.rows.map(r=>element('small','Due '+stamp(r.due,false)))]),
      [parts.reviewTitle], [parts.reviewNote]);

    parts.recent.hidden = !history.length;
    const seen = {};
    refill(parts.emails, parts.lines, history.map(item => {
      const group=groups.find(g=>g.rows.includes(item));
      const name=item.count+' '+item.due;
      seen[name]=(seen[name] || 0)+1;
      const line = group.scope+' · '+group.title+' · '+stamp(item.due,false);
      // Its steps say the rest, under "Just once".
      if (parts.steps && item===latest) return ['steps '+name+' '+seen[name],line];
      return [name+' '+seen[name],line,element('p',group.detail),
        ...(item.count>1 ? [element('p',item.count+' choices grouped.')] : []),
        ...(item.accepted_at ? [element('p','Service accepted '+stamp(item.accepted_at,false))] : []),
        ...(item.delivered_at ? [element('p','Mail server receipt '+stamp(item.delivered_at,false))] : [])];
    }), [parts.emailsTitle]);

    const lately = checked ? 'Last checked '+clock(checked,true) : '';
    const ended = parts.steps && !waiting && watchUntil(latest);
    parts.checked.textContent = lately + (waiting ? CHECKING : ended ? ENDED : '');
    if (waiting) root.dataset.watched = 'yes';
    if (!parts.steps) return;

    drawRequest(latest && progress(latest,now()), waiting ? 'checking' : ended ? 'ended' : '');
    const next = nextRequest(history,now());
    parts.next.textContent = next ? 'Next request possible at '+clock(Math.ceil((next-ahead)/60_000)*60_000)+'.' : '';
    // Still a button the keyboard can reach: it says why it waits.
    if (next) parts.send.setAttribute('aria-disabled','true');
    else parts.send.removeAttribute('aria-disabled');
    // A hold that is over is not left standing beside a button that works again.
    if (!next && parts.onHold && status.textContent === onHold) report('');
    parts.onHold = next > 0;
  }

  // The request's four steps. The same four items stay for as long as the panel does, so that a change of step is a
  // change of colour in its place, which the reader can see happen. The last check stands under them, or at the foot
  // of the panel when there is no request.
  function drawRequest(at, checks = '') {
    parts.card.dataset.request = at ? 'yes' : 'no';
    parts.card.dataset.checks = checks;
    // While the words under the steps can still change there is room for the longest, and it is not taken away again
    // before the panel is next drawn. An outcome that was final when the panel was drawn needs none.
    if (at === unconfirmed || checks) parts.card.dataset.live = 'yes';
    parts.steps.hidden = !at;
    const [here,there] = at ? [parts.under,parts.end] : [parts.end,parts.under];
    if (!here.children.length) {
      there.replaceChildren();
      here.replaceChildren(parts.foot);
    }
    showReport();
    if (!at) return;
    if (!parts.marks) {
      parts.marks = at.steps.map(() => {
        const name = element('b'), time = element('small');
        return {name,time,item:element('li',name,' ',time)};
      });
      parts.outcome = element('p');
      const room = element('div',parts.outcome);
      room.className = 'mail-outcome';
      [room.dataset.room,room.dataset.more] = longest;
      parts.steps.append(Object.assign(element('ol',...parts.marks.map(({item}) => item)),{className:'mail-steps'}),room);
    }
    at.steps.forEach((step,n) => {
      const {name,time,item} = parts.marks[n];
      const when = step.time ? clock(step.time) : '';
      if (name.textContent !== step.label) name.textContent = step.label;
      if (time.textContent !== when) time.textContent = when;
      item.className = 'mail-step is-' + step.state;
      // A step with a time has happened. "Sending" has none until the service answers.
      item.dataset.happened = step.state === 'done' || when ? 'yes' : 'no';
      if (step.at) item.setAttribute('aria-current','step');
      else item.removeAttribute('aria-current');
    });
    parts.outcome.dataset.kind = at.stopped ? 'review' : at.key === 'delivered' ? 'good' : '';
    const words = at.stopped || !at.title ? at.detail : at.title + '. ' + at.detail;
    if (parts.outcome.textContent !== words)
      parts.outcome.replaceChildren(...(at.stopped || !at.title ? [at.detail] : [element('b',at.title+'.'),' '+at.detail]));
  }

  function render(edit=null) {
    const {allowed, enabled, ready, saved, choices} = state;
    const count = choices.filter(c => c.confirmed).length;
    const noChoices = !saved && !choices.length;
    const minimal = !state.owner && !allowed && !saved;
    const answered = parts.card?.dataset.answered;
    parts = {said:{},top:element('div'),stop:element('div'),end:element('div'),issues:new Map(),lines:new Map()};
    unfinished = () => false;
    drawn = settings(state);
    body.replaceChildren();
    for (const shortcut of shortcuts) shortcut.hidden = minimal || !ready || !current;
    const words = element('div');
    words.className = 'mail-words';
    if (!enabled) {
      words.append(element('p', noChoices ? 'No saved choices. New email requests are unavailable.'
        : 'Email paused. Saved choices remain until you unsubscribe.'));
    } else {
      words.append(element('p', 'Email is optional. Your reminders link to My Signals. Symbols, signal names and figures stay on the signed-in page.'));
      if (!ready || !current) words.append(element('p', 'New requests unavailable. Check the publication time and refresh status.'));
    }
    parts.top.className = 'mail-top';
    parts.stop.className = 'mail-stop';
    parts.stop.dataset.room = STOP;
    parts.end.className = 'mail-end';
    parts.top.append(words,parts.stop,said('stop'));
    body.append(parts.top);
    // Keep cancellation reachable without exposing history or new scheduling controls.
    if (minimal) {
      body.append(refreshStatus());
      unsaid();
      drawHistory();
      showReport();
      return;
    }
    parts.reviewTitle=element('strong','Recent email issues');
    parts.reviewNote=element('p','Review delivery details before requesting another email.');
    parts.review=element('section');
    parts.review.className='mail-review';
    parts.checked=element('small');
    parts.foot=element('div',parts.checked,refreshStatus());
    parts.foot.className='mail-foot';
    // The longest this line gets, unseen: its room, however many lines that takes.
    parts.foot.dataset.room='Last checked '+clock(new Date(now()).setHours(12,0,0,0),true)+ENDED;
    parts.end.append(parts.foot);
    body.append(parts.review);
    if (ready && current) body.append(justOnce(answered));
    const plan = part('mail-plan');
    if (choices.length || (ready && current)) body.append(plan);
    if (count) plan.append(timeline(choices));
    for (const item of choices) {
      const label = deliveryName(item) + ' · ' + savedSlot(item.at) +
        (!item.confirmed ? ' · Off until confirmed' : item.combine ? ' · Combined' : '');
      const actions = element('span');
      if (ready && current && !item.confirmed) {
        actions.append(button('Subscribe', pressed => act('subscribe', {
          signal:item.signal, symbol:item.symbol, at:item.at, confirm:true,
        }, 'Subscription confirmed.', {pressed,where:'choices'})));
      }
      if(state.canEdit && ready && current && item.confirmed){
        actions.append(button('Edit',()=>{
          render(item);
          body.querySelector('fieldset select').focus();
        }),' ');
      }
      actions.append(button('Remove', pressed => act('remove', {id:item.id}, 'Choice removed.', {pressed,where:'choices'})));
      plan.append(rows(label, actions));
    }
    plan.append(said('choices'));
    if (ready && current) {
      const signal = element('select');
      for (const [id, item] of Object.entries(DELIVERY_SIGNALS)) {
        signal.add(new Option(item.title, id));
      }
      const ticker = element('select');
      ticker.dataset.mailSymbol='';
      for(const name of new Set([current,...Array.from(document.querySelectorAll('#symbol option'),o=>o.value).filter(Boolean)]))
        ticker.add(new Option(name,name));
      const tickerLabel=element('label','Symbol',ticker);
      const at = element('select');
      for(const slot of DELIVERY_TIMES)at.add(new Option(slot==='update'?'After evening publication':localSlot(slot)+' · '+timeWords(slot),slot));
      const preview=element('section');
      preview.className='schedule-preview';
      preview.setAttribute('aria-live','polite');
      const combine = check();
      const consent = check();
      if(edit){
        signal.value=edit.signal;
        ticker.value=edit.symbol || current;
        at.value=edit.at;
        combine.checked=edit.combine;
      }
      const save = button(edit?'Save changes':'Subscribe to email', pressed => {
        if (!consent.checked) return;
        const symbol = DELIVERY_SIGNALS[signal.value].perSymbol ? ticker.value : '';
        if (choices.some(c => c.id!==edit?.id && c.signal===signal.value && c.symbol===symbol && c.at===at.value && (edit || c.confirmed))) {
          report('Already scheduled. Use Edit to change this delivery.','info','form');
          return;
        }
        const data={signal:signal.value, symbol, at:at.value, combine:combine.checked, confirm:true};
        if(edit)act('replace',{...data,id:edit.id},'Schedule updated.',{pressed,where:'form'});
        else act('subscribe',data,'Subscription confirmed.',{pressed,where:'form'});
      });
      save.disabled = true;
      consent.onchange = () => { save.disabled = !consent.checked || (DELIVERY_SIGNALS[signal.value].perSymbol && !ticker.value); };
      function explain(){
        consent.checked=false;
        save.disabled=true;
        const choice=DELIVERY_SIGNALS[signal.value];
        tickerLabel.hidden=!choice.perSymbol;
        ticker.disabled=!choice.perSymbol;
        const subject=choice.perSymbol?(ticker.value||'Choose a current symbol'):'All symbols';
        const evening=at.value==='update';
        const heading=subject+' · '+choice.title;
        const peers=choices.filter(c=>c.id!==edit?.id && c.confirmed && c.at===at.value && c.combine);
        const next=evening ? 'Weekdays after a new evening publication, from 5 PM Central. No fixed send time.'
          : 'Next weekday slot · '+localSlot(at.value,true);
        const group=combine.checked ? (peers.length ? 'Grouped with '+peers.length+' other selected reminder'+(peers.length===1?'':'s')+' at this time.' : 'Sent separately until another reminder shares this time and grouping.') : 'One separate email per eligible weekday.';
        const message=notice(combine.checked && peers.length ? 'combined' : evening ? 'evening' : 'morning');
        const previewCopy=element('details',element('summary','Preview email'),element('article',element('b',message.subject),element('pre',message.text)));
        previewCopy.className='email-sample';
        preview.replaceChildren(element('strong',heading),element('p',guide[signal.value]),
          element('b',next),element('small',group+' Delivery requires a current publication and access.'),
          ...(choice.perSymbol?[element('small',ONE_SYMBOL)]:[]),previewCopy);
      }
      let touched=!!edit;
      for(const control of [signal,ticker,at,combine])control.onchange=()=>{touched=true;explain();};
      explain();
      const picks=element('section',element('label','Signal',signal),tickerLabel,element('label','When',at));
      picks.className='schedule-picks';
      const form=element('fieldset',element('legend',edit?'Edit '+deliveryName(edit)+' · '+savedSlot(edit.at):'Schedule a weekday email'),picks,preview,
        element('label',combine,' Combine with other choices marked for the same time'),
        element('label',consent,' Email me on this schedule'),press(save,'mail-press mail-save',said('form')));
      unfinished=()=>touched || consent.checked || !!form.contains?.(document.activeElement);
      if(edit){
        form.dataset.editing='yes';
        form.append(button('Cancel edit',()=>render()));
        form.append(element('small','Saving replaces this choice and cancels any pending email that includes it. Other schedules stay in place.'));
      }
      plan.append(form);
    }
    parts.emailsTitle=element('summary','Recent emails');
    parts.emails=element('details');
    parts.emails.className='mail-recent';
    parts.recent=part('mail-emails',parts.emails);
    body.append(parts.recent,parts.end);
    if(state.owner===true)body.append(ledger(data=>desk.deliveryEmail(reader,'ledger',data)));
    unsaid();
    drawHistory();
    showReport();
    watch();
  }
  // The sentence of the hold names Send now. With no such button in the panel any more, it goes too.
  function unsaid() {
    if (!parts.send && status.textContent === onHold) report('');
  }

  const refused = {...unconfirmed,steps:unconfirmed.steps.map(step => ({...step,state:'later'}))};
  const onHold = 'Send now is on hold. Wait five minutes between requests. The limit is three in 24 hours.';
  const REQUESTED = 'One-time email requested. Progress updates below.';
  function justOnce(answered) {
    const once=notice('once');
    const one=element('details',element('summary','Preview one-time email'),element('article',element('b',once.subject),element('pre',once.text)));
    one.className='email-sample';
    parts.send=button('Send now', pressed => {
      // The limits are the database's. This only answers without asking it while they are known to refuse.
      parts.onHold = nextRequest(state?.history || [],now()) > 0;
      if (parts.onHold) return report(onHold,'review','once');
      // Each press is a request of its own, also after one whose answer was lost: with that one's number the database would
      // find the earlier request, send nothing and answer as if it had. One press stays one email however often its call
      // arrives, and the database takes no second request within five minutes.
      act('now', {request:crypto.randomUUID(),confirm:true}, REQUESTED, {pressed,where:'once'});
    });
    parts.send.className='mail-send';
    parts.send.setAttribute('aria-describedby','mail-next');
    parts.next=element('p');
    parts.next.id='mail-next';
    parts.next.className='mail-next';
    parts.steps=element('div');
    parts.steps.className='mail-progress';
    parts.under=element('div');
    parts.under.className='mail-under';
    parts.card=part('mail-once',element('strong','Just once'),
      element('p','Request a link without subscribing. Up to three requests per 24 hours, five minutes apart.'),
      one,press(parts.send,'mail-press',said('once'),parts.next),parts.steps,parts.under);
    if (answered) parts.card.dataset.answered = answered;
    return parts.card;
  }
  // A button with its answer beside it. While a request is shown, Send now's answer has room for its longest words, so
  // the steps under it never move.
  function press(control, name, ...words) {
    const answer=element('div',element('div',...words));
    answer.className='mail-answer';
    answer.dataset.room=onHold;
    return Object.assign(element('div',control,answer),{className:name});
  }
  act();
  return { symbol(value) {
    if (current === value) return;
    current = value;
    if (state && !busy && !stale && !verifying) steady(render);
  }};
}
