import { DELIVERY_SIGNALS, DELIVERY_TIMES, deliveryName, whenWords, dayLine } from '/signals/src/deliveries.js';
import { SIGN_IN_EVENT } from '/signals/src/desk.js';

function element(tag, ...children) {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
}
function button(label, click) {
  const node = element('button', label);
  node.type = 'button';
  node.addEventListener('click', click);
  return node;
}
const check = () => Object.assign(element('input'), { type: 'checkbox' });
const rows = (label, action) => element('div', element('span', label), action);
const statuses = {queued:'Queued',sending:'Sending',retry:'Will retry',accepted:'Accepted by email service',
  delivered:'Delivered to mail server',expired:'Expired',cancelled:'Cancelled',failed:'Failed',bounced:'Bounced',
  complained:'Marked as spam',suppressed:'Stopped by email service'};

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

  const shortcuts = [];
  for (const box of document.querySelectorAll('.signal-card[data-card]')) {
    const id = box.dataset.card;
    const key = ({'five-buys':'buys','five-sells':'sells'})[id] || id;
    if (!Object.hasOwn(DELIVERY_SIGNALS,key)) continue;
    const shortcut = button('Schedule email', () => {
      if (busy || stale || !state?.ready || !current) return;
      root.open = true;
      const select = body.querySelector('select');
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

  async function changed() {
    if (!reader || reader === (await desk.who().catch(() => null))?.id) return;
    stale = true;
    root.hidden = true;
    body.replaceChildren();
    status.textContent = '';
    title.textContent = 'Email updates';
    location.reload();
  }
  for (const event of ['storage', SIGN_IN_EVENT, 'pageshow']) globalThis.addEventListener(event, changed);

  async function act(action = 'state', data = {}, message = '') {
    if (busy || stale) return;
    busy = true;
    for (const shortcut of shortcuts) shortcut.hidden = true;
    for (const control of body.querySelectorAll('button,input,select')) control.disabled = true;
    status.textContent = 'Checking…';
    try {
      reader ||= (await desk.who())?.id;
      if (!reader) return;
      const next = await desk.deliveryEmail(reader, action, data);
      if (stale) return;
      if (action === 'now') request = null;
      if (next.limited) {
        status.textContent = 'Please wait between requests. Up to three one-time emails are available per 24 hours.';
      } else {
        state = next;
        status.textContent = message;
      }
      render();
    } catch {
      if (stale) return;
      root.hidden = false;
      title.textContent = 'Email updates · status unavailable';
      status.textContent = 'Could not confirm your email settings. Check again before retrying.';
      body.replaceChildren(button('Check again', () => act()));
    } finally { busy = false; }
  }

  function render() {
    const {allowed, enabled, ready, saved, choices, history} = state;
    const count = choices.filter(c => c.confirmed).length;
    root.hidden = !allowed && !saved && !status.textContent;
    title.textContent = 'Email updates · ' + (!enabled ? 'Paused' : count ? count + ' scheduled' : 'Off');
    body.replaceChildren();
    if (!enabled) {
      body.append(element('p', 'Email is paused. Your saved choices stay in place unless you unsubscribe.'));
    } else {
      body.append(element('p', 'Emails contain a link to My Signals. Sign in to see your figures and choices.'));
      if (!ready || !current) body.append(element('p', 'New requests are unavailable until a current update is published.'));
    }
    if (count) body.append(timeline(choices));
    for (const item of choices) {
      const label = deliveryName(item) + ' · ' + whenWords(item.at) +
        (!item.confirmed ? ' · Off until confirmed' : item.combine ? ' · Combined' : '');
      const actions = element('span');
      if (ready && current && !item.confirmed) {
        actions.append(button('Subscribe', () => act('subscribe', {
          signal:item.signal, symbol:item.symbol, at:item.at, confirm:true,
        }, 'Subscription confirmed.')));
      }
      actions.append(button('Remove', () => act('remove', {id:item.id}, 'Choice removed.')));
      body.append(rows(label, actions));
    }
    if (ready && current) {
      for (const shortcut of shortcuts) shortcut.hidden = false;
      const signal = element('select');
      for (const [id, item] of Object.entries(DELIVERY_SIGNALS)) {
        signal.add(new Option(item.title + (item.perSymbol ? ' · ' + current : ''), id));
      }
      const at = element('select');
      for (const time of DELIVERY_TIMES) at.add(new Option(time === 'update' ? 'Weekdays after evening publication' : whenWords(time), time));
      const combine = check();
      const consent = check();
      const save = button('Subscribe to email', () => {
        if (!consent.checked) return;
        const symbol = DELIVERY_SIGNALS[signal.value].perSymbol ? current : '';
        if (choices.some(c => c.signal===signal.value && c.symbol===symbol && c.at===at.value && c.confirmed)) {
          status.textContent = 'That delivery is already scheduled.';
          return;
        }
        act('subscribe', { signal:signal.value, symbol, at:at.value, combine:combine.checked, confirm:true }, 'Subscription confirmed.');
      });
      save.disabled = true;
      consent.onchange = () => { save.disabled = !consent.checked; };
      for (const control of [signal, at, combine]) control.onchange = () => { consent.checked = false; save.disabled = true; };
      body.append(element('fieldset', element('legend','Schedule a weekday email'),
        element('label', 'Signal ', signal), element('label', 'When ', at),
        element('label',combine,' Combine with other choices marked for the same time'),
        element('label',consent,' Email me on this schedule'),save));
      body.append(rows('Send one email at the next check without subscribing.', button('Send now', () => {
        request ||= crypto.randomUUID();
        act('now', {request,confirm:true}, 'One-time email requested. Refresh status to check progress.');
      })));
    }
    if (saved || history.some(h => ['queued','retry','sending'].includes(h.status))) {
      body.append(button('Unsubscribe and cancel pending emails', () => act('stop', {}, 'All choices removed and pending emails cancelled.')));
    }
    if (history.length) {
      const list = element('ul');
      for (const item of history) list.append(element('li',
        new Date(item.due).toLocaleString() + ' · ' + (item.count ? 'Scheduled' : 'Send now') + ' · ' + (statuses[item.status] || 'Unknown')));
      body.append(element('details',element('summary','Recent emails · local time'),list));
    }
    body.append(button('Refresh status', () => act()));
  }
  act();
  return { symbol(value) {
    if (current === value) return;
    current = value;
    if (state && !busy && !stale) render();
  }};
}
