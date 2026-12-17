import { notice } from './email-notice.js';
import { ledger } from './email-ledger.js';
import { groupHistory, stamp, statuses } from './notice-ui.js';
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
  node.addEventListener('click', () => { if (!node.disabled) click(); });
  return node;
}
const check = () => Object.assign(element('input'), { type: 'checkbox' });
const rows = (label, action) => element('div', element('span', label), action);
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

  function report(words,kind='info') {
    if(status.textContent===words && status.dataset.kind===kind)return;
    status.dataset.kind=kind;
    status.textContent=words;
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
      root.scrollIntoView({block:'start'});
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
    status.textContent = '';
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
    const words = status.textContent, kind = status.dataset.kind;
    return () => {
      if (symbol !== current) return checkAgain('Email settings not confirmed. Check again.');
      body.replaceChildren(...nodes);
      for (const [node,disabled] of controls) node.disabled = disabled;
      for (const [node,wasHidden] of links) node.hidden = wasHidden;
      title.textContent = heading;
      report(words,kind);
      root.hidden = hidden;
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
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)closeLedger();else resume();});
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
    () => act('stop', {}, 'No saved choices or pending emails shown.'));
  const refreshStatus = () => button('Refresh status', () => act());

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
    report(message, 'review');
    body.replaceChildren(unsubscribe(), refreshStatus());
  }

  function checkAgain(message) {
    if (verifying) { afterVerification = () => checkAgain(message); return; }
    state = null;
    stopOffered = false;
    root.hidden = false;
    title.textContent = 'Email updates · status unavailable';
    report(message, 'review');
    body.replaceChildren(button('Check again', () => act()));
  }

  async function act(action = 'state', data = {}, message = '') {
    const writing = action !== 'state';
    // Even a successful read started during a write can predate that change.
    const duringWrite = writePending;
    if (busy || stale || verifying || (writing && duringWrite)) return;
    const turn = revision;
    busy = true;
    for (const shortcut of shortcuts) shortcut.hidden = true;
    for (const control of body.querySelectorAll('button,input,select')) control.disabled = true;
    root.setAttribute('aria-busy','true');
    const cancelling = action === 'stop' || action === 'remove';
    if (cancelling) {
      title.textContent = 'Email updates · Change pending';
      report('Waiting for confirmation.', 'review');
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
      if (!next || (cancelling && next.limited) || (!next.limited && (typeof next.enabled!=='boolean' || typeof next.ready!=='boolean' ||
          typeof next.allowed!=='boolean' || !Number.isInteger(next.saved)))) throw new Error('Email settings incomplete');
      if (action === 'now') request = null;
      if (next.limited) {
        report('Send now is on hold. Wait five minutes between requests. The limit is three in 24 hours.','review');
      } else {
        if (!identifiable(next) || (action === 'remove' && !matchesRemoval(next, data.id))) return recover();
        state = next;
        if (action === 'stop' && !stopped(next)) report('Change not confirmed. Refresh status before retrying.', 'review');
        else if (action === 'remove' && pending(next.history)) report('Choice no longer listed. Emails still pending or of unknown status may include it. Unsubscribe cancels pending emails.', 'review');
        else report(message);
      }
      render();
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
    }
  }

  function render(edit=null) {
    const {allowed, enabled, ready, saved, choices, history} = state;
    const count = choices.filter(c => c.confirmed).length;
    const groups=groupHistory(history);
    const issues=groups.filter(g=>g.problem);
    const review=issues.reduce((n,g)=>n+g.rows.length,0);
    const outstanding = pending(history);
    const noChoices = !saved && !choices.length;
    const minimal = !state.owner && !allowed && !saved;
    root.hidden = !state.owner && !allowed && noChoices && !outstanding && !status.textContent;
    let summary = 'Saved choices';
    if (noChoices) summary = outstanding ? 'Email pending' : 'Off';
    else if (!minimal && !enabled) summary = 'Paused';
    else if (!minimal && count) summary = count + ' scheduled';
    title.textContent = 'Email updates · ' + summary +
      (enabled && !ready ? ' · Requests unavailable' : '') + (review && !minimal ? ' · '+review+' to review' : '');
    body.replaceChildren();
    if (!enabled) {
      body.append(element('p', noChoices ? 'No saved choices. New email requests are unavailable.'
        : 'Email paused. Saved choices remain until you unsubscribe.'));
    } else {
      body.append(element('p', 'Email is optional. Your reminders link to My Signals. Symbols, signal names and figures stay on the signed-in page.'));
      if (!ready || !current) body.append(element('p', 'New requests unavailable. Check the publication time and refresh status.'));
    }
    stopOffered = !noChoices || outstanding;
    if (stopOffered) body.append(unsubscribe());
    // Keep cancellation reachable without exposing history or new scheduling controls.
    if (minimal) {
      body.append(refreshStatus());
      return;
    }
    if (review) {
      const top=element('section',element('strong','Recent email issues'));
      top.className='mail-review';
      for(const issue of issues){
        const label=issue.scope+' · '+issue.title+(issue.rows.length>1?' × '+issue.rows.length:'');
        top.append(element('details',element('summary',label),element('p',issue.detail),
          ...issue.rows.map(r=>element('small','Due '+stamp(r.due)))));
      }
      top.append(element('p','Review delivery details before requesting another email.'));
      body.append(top);
    }
    if (count) body.append(timeline(choices));
    for (const item of choices) {
      const label = deliveryName(item) + ' · ' + (item.at==='update'?'After evening publication':whenWords(item.at)+' · '+localSlot(item.at)) +
        (!item.confirmed ? ' · Off until confirmed' : item.combine ? ' · Combined' : '');
      const actions = element('span');
      if (ready && current && !item.confirmed) {
        actions.append(button('Subscribe', () => act('subscribe', {
          signal:item.signal, symbol:item.symbol, at:item.at, confirm:true,
        }, 'Subscription confirmed.')));
      }
      if(state.canEdit && ready && current && item.confirmed){
        actions.append(button('Edit',()=>{
          render(item);
          body.querySelector('fieldset select').focus();
        }),' ');
      }
      actions.append(button('Remove', () => act('remove', {id:item.id}, 'Choice removed.')));
      body.append(rows(label, actions));
    }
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
      const save = button(edit?'Save changes':'Subscribe to email', () => {
        if (!consent.checked) return;
        const symbol = DELIVERY_SIGNALS[signal.value].perSymbol ? ticker.value : '';
        if (choices.some(c => c.id!==edit?.id && c.signal===signal.value && c.symbol===symbol && c.at===at.value && (edit || c.confirmed))) {
          report('Already scheduled. Use Edit to change this delivery.');
          return;
        }
        const data={signal:signal.value, symbol, at:at.value, combine:combine.checked, confirm:true};
        if(edit)act('replace',{...data,id:edit.id},'Schedule updated.');
        else act('subscribe',data,'Subscription confirmed.');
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
      for(const control of [signal,ticker,at,combine])control.onchange=explain;
      explain();
      const picks=element('section',element('label','Signal',signal),tickerLabel,element('label','When',at));
      picks.className='schedule-picks';
      const form=element('fieldset',element('legend',edit?'Edit '+deliveryName(edit)+' · '+whenWords(edit.at):'Schedule a weekday email'),picks,preview,
        element('label',combine,' Combine with other choices marked for the same time'),
        element('label',consent,' Email me on this schedule'),save);
      if(edit){
        form.dataset.editing='yes';
        form.append(button('Cancel edit',()=>render()));
        form.append(element('small','Saving replaces this choice and cancels any pending email that includes it. Other schedules stay in place.'));
      }
      body.append(form);
      const once=notice('once');
      const one=element('details',element('summary','Preview one-time email'),element('article',element('b',once.subject),element('pre',once.text)));
      one.className='email-sample';
      body.append(rows(element('section',element('strong','Just once'),element('p','Request a link without subscribing. Up to three requests per 24 hours, five minutes apart.'),one), button('Send now', () => {
        request ||= crypto.randomUUID();
        act('now', {request,confirm:true}, 'One-time email requested. Refresh status to check progress.');
      })));
    }
    if (history.length) {
      const recent=element('details',element('summary','Recent emails · local time'));
      recent.className='mail-recent';
      for (const item of history) {
        const group=groups.find(g=>g.rows.includes(item));
        const summary=element('summary',group.scope+' · '+group.title+' · '+stamp(item.due));
        const details=element('details',summary,element('p',group.detail));
        if(item.count>1)details.append(element('p',item.count+' choices grouped.'));
        if(item.accepted_at)details.append(element('p','Service accepted '+stamp(item.accepted_at)));
        if(item.delivered_at)details.append(element('p','Mail server receipt '+stamp(item.delivered_at)));
        recent.append(details);
      }
      body.append(recent);
    }
    body.append(refreshStatus());
    if(state.owner===true)body.append(ledger(data=>desk.deliveryEmail(reader,'ledger',data)));
  }
  act();
  return { symbol(value) {
    if (current === value) return;
    current = value;
    if (state && !busy && !stale && !verifying) render();
  }};
}
