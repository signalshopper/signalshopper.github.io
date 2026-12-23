import { notice } from './email-notice.js';
import { ledger } from './email-ledger.js';
import { groupHistory, lastRequest, nextRequest, progress, stamp, statuses, watchUntil } from './notice-ui.js';
import { DELIVERY_SIGNALS, DELIVERY_TIMES, deliveryName, whenWords, dayLine, nextDelivery, timeWords } from '/signals/src/deliveries.js';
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
function localSlot(at,full=false){
  if(at==='update')return 'After evening publication';
  return nextDelivery(at).toLocaleString('en-US',{...(full?{weekday:'short',month:'short',day:'numeric'}:{}),
    hour:'numeric',minute:'2-digit',timeZoneName:'short'});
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
  let reader, state, current = '', busy = false, stale = false, request;
  let stopOffered = false;
  let writePending = false, checkDeadline;
  const timeout = new Error('Email request timed out');
  let revision = 0, invalidateLookup, verifying, afterVerification;

  // What the panel draws from the history alone. A check fills these again and leaves the rest of the panel,
  // an unfinished schedule or an open preview with it, as the reader had it.
  let parts = {}, drawn = null, unfinished = () => false;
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
      node.dataset.kind=status.dataset.kind || 'info';
      node.textContent=name===place ? status.textContent : '';
    }
    if(parts.said?.[place] || (place==='progress' && parts.steps))status.dataset.placed='yes';
    else delete status.dataset.placed;
  }
  function said(name) {
    const node = element('p');
    node.className = 'mail-said';
    parts.said[name] = node;
    return node;
  }
  // Nothing drawn is left to fill.
  function forget() {
    parts = {};
    drawn = null;
    unfinished = () => false;
    rest();
  }
  const shortcuts = [];
  for (const box of document.querySelectorAll('.signal-card[data-card]')) {
    const id = box.dataset.card;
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
    box.querySelector('.signal-body').append(shortcut);
    shortcuts.push(shortcut);
  }

  function conceal() {
    root.hidden = true;
    for (const shortcut of shortcuts) shortcut.hidden = true;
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
    if (state && !busy && !stale && !verifying) drawHistory();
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
  const unsubscribe = () => button('Unsubscribe and cancel pending emails',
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
    root.hidden = false;
    title.textContent = 'Email updates · Status uncertain';
    forget();
    report(message, 'review');
    body.replaceChildren(unsubscribe(), refreshStatus());
  }

  function checkAgain(message) {
    if (verifying) { afterVerification = () => checkAgain(message); return; }
    state = null;
    stopOffered = false;
    root.hidden = false;
    title.textContent = 'Email updates · status unavailable';
    forget();
    report(message, 'review');
    body.replaceChildren(button('Check again', pressed => act('state', {}, '', {pressed})));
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
    if (next) hold = setTimeout(() => { hold = undefined; drawHistory(); watch(); }, Math.min(next - now(), 2_000_000_000));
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
      drawHistory();
      return watch();
    }
    const before = heading();
    const same = settings(next) === drawn;
    const keep = same || (unfinished() && access(next) === access(state));
    took(keep && !same ? {...state,history:next.history} : next);
    announce(before);
    if (keep) drawHistory();
    else render();
    watch();
  }
  const heading = () => {
    const row = state && lastRequest(state.history,now());
    return row ? row.due + progress(row,now()).title : '';
  };
  function announce(before) {
    const row = lastRequest(state.history,now());
    if (!row || !state.ready || !current || heading() === before) return;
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
    const links = shortcuts.map(node => [node,node.hidden]);
    const controls = Array.from(body.querySelectorAll('button,input,select'), node => [node,node.disabled]);
    for (const shortcut of shortcuts) shortcut.hidden = true;
    for (const [control] of controls) control.disabled = true;
    if (pressed) pressed.dataset.busy = 'yes';
    root.setAttribute('aria-busy','true');
    const cancelling = action === 'stop' || action === 'remove';
    // The press is answered in the same moment, before the database is.
    if (writing) {
      if (action === 'now') title.textContent = 'Email updates · Requesting';
      else title.textContent = 'Email updates · Change pending';
      report('Waiting for confirmation.', 'review', where);
    }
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
      const next = await Promise.race([work, deadline]);
      if (stale) return;
      if (Date.now() >= expires) throw timeout;
      if (turn !== revision) return checkAgain('Email settings not confirmed. Check again.');
      if (duringWrite) return checkAgain('The previous request was still pending when this check began. Its outcome is not confirmed. Check again later.');
      if (!next || (cancelling && next.limited) || (!next.limited && !complete(next))) throw new Error('Email settings incomplete');
      if (action === 'now') request = null;
      if (next.limited) report(onHold,'review',where);
      else {
        if (!identifiable(next) || (action === 'remove' && !matchesRemoval(next, data.id))) return recover();
        const before = heading();
        took(next);
        if (action === 'stop' && !stopped(next)) report('Change not confirmed. Refresh status before retrying.', 'review', where);
        else if (action === 'remove' && pending(next.history)) report('Choice no longer listed. Emails still pending or of unknown status may include it. Unsubscribe cancels pending emails.', 'review', where);
        else report(message,'info',where);
        if (pressed && !writing) announce(before);
      }
      // The same settings: keep every control as it was, and fill in what the history says.
      if ((action === 'state' || action === 'now') && settings(state) === drawn) {
        for (const [control,disabled] of controls) control.disabled = disabled;
        for (const [node,hidden] of links) node.hidden = hidden;
        drawHistory();
      } else render();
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
      root.removeAttribute('aria-busy');
      if (pressed) delete pressed.dataset.busy;
      // A disabled button drops the keyboard's place. Give it back, or the first control there now.
      if (focused && !root.hidden && (!document.activeElement || document.activeElement === document.body)) {
        const label = pressed.textContent;
        const all = Array.from(body.querySelectorAll('button'));
        (all.find(node => node === pressed) || all.find(node => node.textContent === label) || all[0])?.focus({preventScroll:true});
      }
      watch();
    }
  }

  // Refill a list of details in place, so one the reader has opened stays open and keeps the keyboard's place.
  function refill(box, kept, entries, before = [], after = []) {
    const nodes = entries.map(([name,label,...content]) => {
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
    const issues=groups.filter(g=>g.problem);
    const review=issues.reduce((n,g)=>n+g.rows.length,0);
    const outstanding = pending(history);
    const noChoices = !saved && !choices.length;
    const minimal = !state.owner && !allowed && !saved;
    const latest = lastRequest(history,now());
    root.hidden = !state.owner && !allowed && noChoices && !outstanding && !status.textContent;
    let summary = 'Saved choices';
    if (noChoices) summary = outstanding ? 'Email pending' : 'Off';
    else if (!minimal && !enabled) summary = 'Paused';
    else if (!minimal && count) summary = count + ' scheduled';
    title.textContent = 'Email updates · ' + summary +
      (!noChoices && latest && pending([latest]) ? ' · Email pending' : '') +
      (enabled && !ready ? ' · Requests unavailable' : '') + (review && !minimal ? ' · '+review+' to review' : '');
    stopOffered = !noChoices || outstanding;
    if (stopOffered !== parts.stopShown) {
      parts.stopShown = stopOffered;
      parts.stop.replaceChildren(...(stopOffered ? [unsubscribe()] : []));
    }
    if (minimal) return;

    parts.review.hidden = !review;
    refill(parts.review, parts.issues, issues.map(issue => [issue.scope+' '+issue.title,
      issue.scope+' · '+issue.title+(issue.rows.length>1?' × '+issue.rows.length:''),
      element('p',issue.detail),...issue.rows.map(r=>element('small','Due '+stamp(r.due)))]),
      [parts.reviewTitle], [parts.reviewNote]);

    parts.recent.hidden = !history.length;
    const seen = {};
    refill(parts.emails, parts.lines, history.map(item => {
      const group=groups.find(g=>g.rows.includes(item));
      const name=item.count+' '+item.due;
      seen[name]=(seen[name] || 0)+1;
      return [name+' '+seen[name],group.scope+' · '+group.title+' · '+stamp(item.due),element('p',group.detail),
        ...(item.count>1 ? [element('p',item.count+' choices grouped.')] : []),
        ...(item.accepted_at ? [element('p','Service accepted '+stamp(item.accepted_at))] : []),
        ...(item.delivered_at ? [element('p','Mail server receipt '+stamp(item.delivered_at))] : [])];
    }), [parts.emailsTitle]);

    const lately = checked ? 'Last checked '+clock(checked,true) : '';
    const waiting = watched();
    const ended = parts.steps && !waiting && watchUntil(latest);
    parts.checked.textContent = lately + (waiting ? ' · Checks every 20 seconds'
      : ended ? ' · Automatic checks ended. Refresh status to check again.' : '');
    if (!parts.steps) return;

    parts.steps.hidden = !latest;
    if (latest) {
      const at = progress(latest,now());
      const {steps,title:words,detail,stopped:failed} = at;
      const shown = JSON.stringify(at);
      if (shown !== parts.shown) parts.steps.replaceChildren(Object.assign(element('ol',...steps.map(step => {
        const item=element('li',element('b',step.label),...(step.time ? [' ',element('small',clock(step.time))] : []));
        item.className='mail-step is-'+step.state;
        if(step.at)item.setAttribute('aria-current','step');
        return item;
      })),{className:'mail-steps'}),
      failed ? element('p',detail) : element('p',element('b',words+'.'),' '+detail));
      parts.shown = shown;
    }
    const next = nextRequest(history,now());
    parts.next.textContent = next ? 'Next request possible at '+clock(Math.ceil((next-ahead)/60_000)*60_000)+'.' : '';
    // Still a button the keyboard can reach: it says why it waits.
    if (next) parts.send.setAttribute('aria-disabled','true');
    else parts.send.removeAttribute('aria-disabled');
  }

  function render(edit=null) {
    const {allowed, enabled, ready, saved, choices} = state;
    const count = choices.filter(c => c.confirmed).length;
    const noChoices = !saved && !choices.length;
    const minimal = !state.owner && !allowed && !saved;
    parts = {said:{},stop:element('div'),issues:new Map(),lines:new Map()};
    unfinished = () => false;
    drawn = settings(state);
    body.replaceChildren();
    const top = element('div');
    top.className = 'mail-top';
    if (!enabled) {
      top.append(element('p', noChoices ? 'No saved choices. New email requests are unavailable.'
        : 'Email paused. Saved choices remain until you unsubscribe.'));
    } else {
      top.append(element('p', 'Email is optional. Your reminders link to My Signals. Symbols, signal names and figures stay on the signed-in page.'));
      if (!ready || !current) top.append(element('p', 'New requests unavailable. Check the publication time and refresh status.'));
    }
    top.append(parts.stop,said('stop'));
    body.append(top);
    // Keep cancellation reachable without exposing history or new scheduling controls.
    if (minimal) {
      body.append(refreshStatus());
      drawHistory();
      showReport();
      return;
    }
    parts.reviewTitle=element('strong','Recent email issues');
    parts.reviewNote=element('p','Review delivery details before requesting another email.');
    parts.review=element('section');
    parts.review.className='mail-review';
    parts.checked=element('small');
    const foot=element('div',parts.checked,refreshStatus());
    foot.className='mail-foot';
    body.append(parts.review);
    if (ready && current) body.append(justOnce(foot));
    const plan = part('mail-plan');
    if (choices.length || (ready && current)) body.append(plan);
    if (count) plan.append(timeline(choices));
    for (const item of choices) {
      const label = deliveryName(item) + ' · ' + (item.at==='update'?'After evening publication':whenWords(item.at)+' · '+localSlot(item.at)) +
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
    if (choices.length) plan.append(said('choices'));
    if (ready && current) {
      for (const shortcut of shortcuts) shortcut.hidden = false;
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
          : 'Next weekday slot · '+localSlot(at.value,true)+' ('+timeWords(at.value)+')';
        const group=combine.checked ? (peers.length ? 'Grouped with '+peers.length+' other selected reminder'+(peers.length===1?'':'s')+' at this time.' : 'Sent separately until another reminder shares this time and grouping.') : 'One separate email per eligible weekday.';
        const message=notice(combine.checked && peers.length ? 'combined' : evening ? 'evening' : 'morning');
        const previewCopy=element('details',element('summary','Preview email'),element('article',element('b',message.subject),element('pre',message.text)));
        previewCopy.className='email-sample';
        preview.replaceChildren(element('strong',heading),element('p',guide[signal.value]),
          element('b',next),element('small',group+' Delivery requires a current publication and access.'),previewCopy);
      }
      let touched=!!edit;
      for(const control of [signal,ticker,at,combine])control.onchange=()=>{touched=true;explain();};
      explain();
      const picks=element('section',element('label','Signal',signal),tickerLabel,element('label','When',at));
      picks.className='schedule-picks';
      const form=element('fieldset',element('legend',edit?'Edit '+deliveryName(edit)+' · '+whenWords(edit.at):'Schedule a weekday email'),picks,preview,
        element('label',combine,' Combine with other choices marked for the same time'),
        element('label',consent,' Email me on this schedule'),save,said('form'));
      unfinished=()=>touched || consent.checked || !!form.contains?.(document.activeElement);
      if(edit){
        form.dataset.editing='yes';
        form.append(button('Cancel edit',()=>render()));
        form.append(element('small','Saving replaces this choice and cancels any pending email that includes it. Other schedules stay in place.'));
      }
      plan.append(form);
    }
    parts.emailsTitle=element('summary','Recent emails · local time');
    parts.emails=element('details');
    parts.emails.className='mail-recent';
    parts.recent=part('',parts.emails);
    body.append(parts.recent);
    if (!ready || !current) body.append(foot);
    if(state.owner===true)body.append(ledger(data=>desk.deliveryEmail(reader,'ledger',data)));
    drawHistory();
    showReport();
    watch();
  }

  const onHold = 'Send now is on hold. Wait five minutes between requests. The limit is three in 24 hours.';
  function justOnce(foot) {
    const once=notice('once');
    const one=element('details',element('summary','Preview one-time email'),element('article',element('b',once.subject),element('pre',once.text)));
    one.className='email-sample';
    parts.send=button('Send now', pressed => {
      // The limits are the database's. This only answers without asking it while they are known to refuse.
      if (nextRequest(state?.history || [],now())) return report(onHold,'review','once');
      request ||= crypto.randomUUID();
      act('now', {request,confirm:true}, 'One-time email requested. Progress updates below.', {pressed,where:'once'});
    });
    parts.send.className='mail-send';
    parts.send.setAttribute('aria-describedby','mail-next');
    parts.next=element('p');
    parts.next.id='mail-next';
    parts.next.className='mail-next';
    parts.steps=element('div');
    parts.steps.className='mail-progress';
    const answer=element('div',said('once'),parts.next);
    answer.className='mail-answer';
    const press=element('div',parts.send,answer);
    press.className='mail-press';
    return part('mail-once',element('strong','Just once'),
      element('p','Request a link without subscribing. Up to three requests per 24 hours, five minutes apart.'),
      one,press,parts.steps,foot);
  }
  act();
  return { symbol(value) {
    if (current === value) return;
    current = value;
    if (state && !busy && !stale && !verifying) render();
  }};
}
