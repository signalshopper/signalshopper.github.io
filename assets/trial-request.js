// The "Request a trial" form.
//
// Any link on a page that carries data-trial opens it:
//
//   <a href="/#contact" data-trial="full">Request a trial</a>
//   <a href="/#contact" data-trial="evaluation" data-trial-signal="Dealer Gamma">Request a trial</a>
//
// data-trial names the licence the visitor was looking at (evaluation, single, full or firm), and
// data-trial-signal, if it is there, ticks one signal. The href is where the link goes when this script
// has not run.
//
// The form is posted to SignalShopper's Cloudflare Worker (_trial-worker/), which mails it on. No address
// of ours is in this file or on the page: the Worker alone knows where the mail goes.
//
// The form carries its own styles, each under .ss-trial, so it looks the same on a page with Tailwind
// (the landing page) as on one without (the store).

(function () {
  'use strict';

  // Where the form is posted. On a page served from this computer it is a Worker run on this computer
  // (_trial-worker/README.md says how).
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var ENDPOINT = LOCAL ? 'http://localhost:8788/trial' : 'https://forms.signalshopper.com/trial';

  var PHONE = '+1 (801) 252-5155';
  var SIGNALS = ['Pricing Engine', 'Dealer Gamma', 'Probability Zones', 'Volatility Pack'];
  var NOTE_MAX = 1000;

  // The four licences, as the pricing table has them. `pick` says how the signals are chosen:
  // any number of them, exactly one, or all four with nothing to choose.
  var PLANS = [
    { id: 'evaluation', name: 'Evaluation', price: 'Free', per: '30 days, one desk', pick: 'any',
      ask: 'Which signals would you like to try?', hint: 'Any of them, or all four.',
      title: 'Request a trial', send: 'Request a trial' },
    { id: 'single', name: 'Single signal', price: '$24,000', per: 'a year, per desk', pick: 'one',
      ask: 'Which signal?', hint: 'One signal of your choice.',
      title: 'Request a trial', send: 'Request a trial' },
    { id: 'full', name: 'Full suite', price: '$60,000', per: 'a year, per desk', pick: 'all',
      ask: 'Signals', hint: 'All four are in the full suite.',
      title: 'Request a trial', send: 'Request a trial' },
    { id: 'firm', name: 'Firm-wide', price: 'Quote', per: 'several desks', pick: 'any',
      ask: 'Which signals are you interested in?', hint: 'Any of them, or all four.',
      title: 'Talk to us', send: 'Send' },
  ];

  var CSS = [
    '.ss-trial { --bg: #111827; --panel: #1F2937; --line: #374151; --text: #F3F4F6; --muted: #9CA3AF; --blue: #3B82F6; --bad: #F87171; --good: #34D399;',
    '  font-family: Inter, system-ui, sans-serif; font-size: 15px; line-height: 1.45; color: var(--text); background: var(--bg);',
    '  border: 1px solid var(--line); border-radius: 14px; padding: 0; margin: auto; width: min(620px, calc(100vw - 24px));',
    '  max-height: min(92vh, 92dvh); overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55); }',
    '.ss-trial[open] { display: flex; flex-direction: column; animation: ss-trial-in 0.18s ease-out; }',
    '.ss-trial::backdrop { background: rgba(3, 7, 18, 0.72); backdrop-filter: blur(3px); }',
    '@keyframes ss-trial-in { from { opacity: 0; transform: translateY(10px) scale(0.985); } to { opacity: 1; transform: none; } }',
    '.ss-trial *, .ss-trial *::before, .ss-trial *::after { box-sizing: border-box; }',
    '.ss-trial h2, .ss-trial p, .ss-trial fieldset, .ss-trial legend { margin: 0; padding: 0; border: 0; min-width: 0; }',
    '.ss-trial .sst-head { display: flex; align-items: flex-start; gap: 12px; padding: 20px 22px 14px; border-bottom: 1px solid var(--line); }',
    '.ss-trial h2 { font-size: 21px; font-weight: 700; color: #fff; letter-spacing: -0.01em; }',
    '.ss-trial .sst-sub { color: var(--muted); font-size: 14px; margin-top: 3px; }',
    '.ss-trial .sst-x { margin-left: auto; flex: none; width: 34px; height: 34px; border-radius: 8px; border: 1px solid transparent; background: transparent;',
    '  color: var(--muted); font: inherit; font-size: 22px; line-height: 1; cursor: pointer; }',
    '.ss-trial .sst-x:hover { color: #fff; background: var(--panel); border-color: var(--line); }',
    '.ss-trial form { display: flex; flex-direction: column; min-height: 0; margin: 0; }',
    '.ss-trial .sst-body { padding: 18px 22px 6px; overflow-y: auto; display: flex; flex-direction: column; gap: 18px; overscroll-behavior: contain; }',
    '.ss-trial .sst-label, .ss-trial legend { display: block; font-size: 13px; font-weight: 500; color: #D1D5DB; margin-bottom: 6px; }',
    '.ss-trial .sst-opt { color: var(--muted); font-weight: 400; }',
    '.ss-trial .sst-hint { color: var(--muted); font-size: 13px; margin-top: 6px; }',

    /* The licences: four cards, one of them chosen. */
    '.ss-trial .sst-plans { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }',
    '.ss-trial .sst-plan { position: relative; display: flex; flex-direction: column; gap: 1px; padding: 10px 11px; border: 1px solid var(--line); border-radius: 10px;',
    '  background: var(--panel); cursor: pointer; transition: border-color 0.15s, background-color 0.15s, transform 0.15s; }',
    '.ss-trial .sst-plan:hover { border-color: #6B7280; }',
    '.ss-trial .sst-plan input, .ss-trial .sst-chip input { position: absolute; opacity: 0; pointer-events: none; }',
    '.ss-trial .sst-plan b { font-size: 13px; font-weight: 600; color: #fff; }',
    '.ss-trial .sst-plan span { font-size: 17px; font-weight: 700; color: var(--blue); }',
    '.ss-trial .sst-plan small { font-size: 11.5px; color: var(--muted); }',
    '.ss-trial .sst-plan.on { border-color: var(--blue); background: rgba(59, 130, 246, 0.12); box-shadow: 0 0 0 1px var(--blue) inset; }',
    '.ss-trial .sst-plan:focus-within, .ss-trial .sst-chip:focus-within { outline: 2px solid #93C5FD; outline-offset: 2px; }',

    /* The signals: chips that are ticked, or one chosen, or all four held on. */
    '.ss-trial .sst-chips { display: flex; flex-wrap: wrap; gap: 8px; }',
    '.ss-trial .sst-chip { position: relative; display: inline-flex; align-items: center; gap: 7px; padding: 7px 13px 7px 10px; border: 1px solid var(--line);',
    '  border-radius: 999px; background: transparent; color: #D1D5DB; font-size: 14px; cursor: pointer; user-select: none; transition: border-color 0.15s, background-color 0.15s, color 0.15s; }',
    '.ss-trial .sst-chip:hover { border-color: #6B7280; }',
    '.ss-trial .sst-chip i { width: 16px; height: 16px; flex: none; border-radius: 50%; border: 1.5px solid #6B7280; display: grid; place-items: center; transition: background-color 0.15s, border-color 0.15s; }',
    '.ss-trial .sst-chip i::after { content: ""; width: 8px; height: 4px; border-left: 2px solid #fff; border-bottom: 2px solid #fff; transform: rotate(-45deg) translateY(-1px) scale(0); transition: transform 0.15s; }',
    '.ss-trial .sst-chip.on { border-color: var(--blue); background: rgba(59, 130, 246, 0.14); color: #fff; }',
    '.ss-trial .sst-chip.on i { background: var(--blue); border-color: var(--blue); }',
    '.ss-trial .sst-chip.on i::after { transform: rotate(-45deg) translateY(-1px) scale(1); }',
    '.ss-trial .sst-chip.held { cursor: default; opacity: 0.9; }',

    '.ss-trial .sst-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }',
    '.ss-trial .sst-field { min-width: 0; }',
    '.ss-trial .sst-wide { grid-column: 1 / -1; }',
    '.ss-trial input[type=text], .ss-trial input[type=email], .ss-trial input[type=number], .ss-trial textarea {',
    '  display: block; width: 100%; margin: 0; font: inherit; color: var(--text); background: #0B1220; border: 1px solid var(--line); border-radius: 8px;',
    '  padding: 9px 11px; transition: border-color 0.15s, box-shadow 0.15s; appearance: none; }',
    '.ss-trial textarea { resize: vertical; min-height: 78px; max-height: 220px; }',
    '.ss-trial input::placeholder, .ss-trial textarea::placeholder { color: #6B7280; }',
    '.ss-trial input:focus, .ss-trial textarea:focus { outline: none; border-color: var(--blue); box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.25); }',
    '.ss-trial .sst-field.bad input, .ss-trial .sst-field.bad textarea { border-color: var(--bad); }',
    '.ss-trial .sst-field.bad input:focus, .ss-trial .sst-field.bad textarea:focus { box-shadow: 0 0 0 3px rgba(248, 113, 113, 0.22); }',
    '.ss-trial .sst-field.good input { border-color: rgba(52, 211, 153, 0.55); }',
    '.ss-trial .sst-err { color: var(--bad); font-size: 12.5px; margin-top: 4px; min-height: 0; }',
    '.ss-trial .sst-count { float: right; color: var(--muted); font-size: 12px; font-weight: 400; }',
    '.ss-trial .sst-count.near { color: #FBBF24; }',
    '.ss-trial .sst-trap { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }',
    '.ss-trial [hidden] { display: none !important; }',

    '.ss-trial .sst-foot { display: flex; align-items: center; gap: 12px; padding: 14px 22px 18px; border-top: 1px solid var(--line); margin-top: 12px; }',
    '.ss-trial .sst-said { flex: 1; min-width: 0; font-size: 13px; color: var(--muted); }',
    '.ss-trial .sst-said.bad { color: var(--bad); }',
    '.ss-trial .sst-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font: inherit; font-weight: 600; border-radius: 8px;',
    '  padding: 10px 18px; cursor: pointer; border: 1px solid var(--line); background: transparent; color: #D1D5DB; transition: background-color 0.15s, border-color 0.15s, opacity 0.15s; }',
    '.ss-trial .sst-btn:hover { border-color: #9CA3AF; color: #fff; }',
    '.ss-trial .sst-btn.go { background: var(--blue); border-color: var(--blue); color: #fff; min-width: 150px; }',
    '.ss-trial .sst-btn.go:hover { background: #2563EB; border-color: #2563EB; }',
    '.ss-trial .sst-btn[disabled] { opacity: 0.7; cursor: progress; }',
    '.ss-trial .sst-btn:focus-visible, .ss-trial .sst-x:focus-visible { outline: 2px solid #93C5FD; outline-offset: 2px; }',
    '.ss-trial .sst-spin { width: 15px; height: 15px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, 0.35); border-top-color: #fff; animation: ss-trial-spin 0.7s linear infinite; }',
    '@keyframes ss-trial-spin { to { transform: rotate(360deg); } }',

    /* What is shown once it has gone. */
    '.ss-trial .sst-done { padding: 34px 26px 28px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; }',
    '.ss-trial .sst-tick { width: 54px; height: 54px; border-radius: 50%; background: rgba(52, 211, 153, 0.14); border: 1.5px solid var(--good); display: grid; place-items: center; margin-bottom: 6px; }',
    '.ss-trial .sst-tick::after { content: ""; width: 20px; height: 10px; border-left: 3px solid var(--good); border-bottom: 3px solid var(--good); transform: rotate(-45deg) translateY(-3px); }',
    '.ss-trial .sst-done p { color: var(--muted); max-width: 42ch; }',
    '.ss-trial .sst-done p b { color: var(--text); font-weight: 600; overflow-wrap: anywhere; }',
    '.ss-trial .sst-done .sst-btn { margin-top: 12px; }',

    '@media (max-width: 600px) {',
    '  .ss-trial { width: 100vw; max-width: 100vw; max-height: min(94vh, 94dvh); margin: auto 0 0; border-radius: 16px 16px 0 0; border-width: 1px 0 0; }',
    '  .ss-trial .sst-head { padding: 16px 16px 12px; } .ss-trial .sst-body { padding: 14px 16px 4px; }',
    '  .ss-trial .sst-foot { padding: 12px 16px calc(14px + env(safe-area-inset-bottom)); flex-wrap: wrap; }',
    '  .ss-trial .sst-said { flex-basis: 100%; } .ss-trial .sst-btn.go { flex: 1; }',
    '  .ss-trial .sst-plans { grid-template-columns: 1fr 1fr; } .ss-trial .sst-grid { grid-template-columns: 1fr; }',
    /* Under 16px, a phone zooms the page in when a field is tapped. */
    '  .ss-trial input[type=text], .ss-trial input[type=email], .ss-trial input[type=number], .ss-trial textarea { font-size: 16px; }',
    '}',
    '@media (prefers-reduced-motion: reduce) { .ss-trial[open], .ss-trial .sst-spin { animation: none; } .ss-trial * { transition: none !important; } }',
  ].join('\n');

  /** An element with attributes and children. Text is always set as text, never read as markup. */
  function el(tag, attrs, kids) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (attrs[k] === true) node.setAttribute(k, '');
      else if (attrs[k] !== false && attrs[k] != null) node.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (kid) { if (kid) node.append(kid); });
    return node;
  }

  function planOf(id) {
    return PLANS.filter(function (p) { return p.id === id; })[0] || PLANS[0];
  }

  // What is wrong with each field as it stands, in words for the person filling it in. '' is nothing wrong.
  var CHECKS = {
    name: function (v) { return v ? '' : 'Your name, please.'; },
    email: function (v) {
      if (!v) return 'An email address we can reply to.';
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'That does not look like an email address.';
    },
    firm: function (v) { return v ? '' : 'The firm your desk is at.'; },
    desks: function (v) {
      if (!v) return '';
      return /^\d{1,4}$/.test(v) && Number(v) > 0 ? '' : 'A number of desks, such as 3.';
    },
  };

  var dialog = null;   // built the first time it is opened
  var ui = {};         // the parts of it the code below reaches for
  var state = { plan: 'evaluation', signals: [], signalsAsked: false, sending: false, opener: null };

  function build() {
    document.head.append(el('style', { text: CSS }));

    ui.title = el('h2', { id: 'ss-trial-title' });
    ui.sub = el('p', { class: 'sst-sub' });
    ui.x = el('button', { type: 'button', class: 'sst-x', 'aria-label': 'Close', text: '\u00d7' });

    // The licences.
    ui.plans = el('div', { class: 'sst-plans', role: 'radiogroup', 'aria-label': 'Licence' }, PLANS.map(function (p) {
      var input = el('input', { type: 'radio', name: 'plan', value: p.id });
      input.addEventListener('change', function () { setPlan(p.id); });
      return el('label', { class: 'sst-plan', 'data-plan': p.id }, [
        input, el('b', { text: p.name }), el('span', { text: p.price }), el('small', { text: p.per }),
      ]);
    }));

    // The signals. Drawn again each time the licence changes, because the licence says how they are chosen.
    ui.signalsAsk = el('legend');
    ui.chips = el('div', { class: 'sst-chips' });
    ui.signalsHint = el('p', { class: 'sst-hint' });
    ui.signalsErr = el('p', { class: 'sst-err', role: 'alert' });

    ui.fields = {};
    function field(key, label, attrs, optional, wide) {
      var id = 'ss-trial-' + key;
      var input = el(attrs.tag || 'input', Object.assign({ id: id, name: key }, attrs, { tag: null }));
      var err = el('p', { class: 'sst-err', id: id + '-err', role: 'alert' });
      input.setAttribute('aria-describedby', id + '-err');
      var lab = el('label', { class: 'sst-label', for: id }, [label, optional ? el('span', { class: 'sst-opt', text: ' (optional)' }) : null]);
      var box = el('div', { class: 'sst-field' + (wide ? ' sst-wide' : '') }, [lab, input, err]);
      ui.fields[key] = { box: box, input: input, err: err, label: lab, touched: false };
      // Say what is wrong when the person leaves the field, and take it back the moment they put it right.
      // An empty field is left alone until the form is sent: closing the form, or passing through a
      // field on the way to another, is not a mistake.
      input.addEventListener('blur', function () {
        if (!input.value.trim() && !ui.fields[key].touched) return;
        ui.fields[key].touched = true; check(key);
      });
      input.addEventListener('input', function () { if (ui.fields[key].touched) check(key); clearSaid(); });
      return box;
    }

    var grid = el('div', { class: 'sst-grid' }, [
      field('name', 'Name', { type: 'text', autocomplete: 'name', maxlength: 100, required: true }),
      field('email', 'Work email', { type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: 254, required: true, placeholder: 'you@yourfirm.com' }),
      field('firm', 'Firm', { type: 'text', autocomplete: 'organization', maxlength: 120, required: true }),
      field('role', 'Role', { type: 'text', autocomplete: 'organization-title', maxlength: 100, placeholder: 'Portfolio manager, trader\u2026' }, true),
      field('desks', 'How many desks?', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: '3' }, true),
      field('message', 'Anything we should know?', { tag: 'textarea', maxlength: NOTE_MAX, rows: 3, placeholder: 'The symbols you trade, how you would use the signals, when you would like to start\u2026' }, true, true),
    ]);

    // How much of the note is used, counted as it is typed.
    ui.count = el('span', { class: 'sst-count', 'aria-hidden': 'true' });
    ui.fields.message.label.append(ui.count);
    ui.fields.message.input.addEventListener('input', count);

    // A field no person sees. Something that fills it in is not a person.
    ui.trap = el('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off' });

    ui.said = el('p', { class: 'sst-said', role: 'status', 'aria-live': 'polite' });
    ui.cancel = el('button', { type: 'button', class: 'sst-btn', text: 'Cancel' });
    ui.go = el('button', { type: 'submit', class: 'sst-btn go' });

    ui.body = el('div', { class: 'sst-body' }, [
      el('fieldset', {}, [el('legend', { text: 'Licence you are looking at' }), ui.plans]),
      el('fieldset', {}, [ui.signalsAsk, ui.chips, ui.signalsHint, ui.signalsErr]),
      grid,
      el('div', { class: 'sst-trap', 'aria-hidden': 'true' }, [el('label', {}, ['Website', ui.trap])]),
    ]);
    ui.form = el('form', { novalidate: true }, [ui.body, el('div', { class: 'sst-foot' }, [ui.said, ui.cancel, ui.go])]);

    // What takes the form's place once it has gone.
    ui.doneTitle = el('h2', { id: 'ss-trial-done', tabindex: '-1' });
    ui.doneSay = el('p');
    ui.doneClose = el('button', { type: 'button', class: 'sst-btn go', text: 'Done' });
    ui.done = el('div', { class: 'sst-done', hidden: true }, [el('div', { class: 'sst-tick', 'aria-hidden': 'true' }), ui.doneTitle, ui.doneSay, ui.doneClose]);

    ui.head = el('div', { class: 'sst-head' }, [el('div', {}, [ui.title, ui.sub]), ui.x]);
    dialog = el('dialog', { class: 'ss-trial', 'aria-labelledby': 'ss-trial-title' }, [ui.head, ui.form, ui.done]);
    document.body.append(dialog);

    ui.x.addEventListener('click', close);
    ui.cancel.addEventListener('click', close);
    ui.doneClose.addEventListener('click', close);
    ui.form.addEventListener('submit', send);
    // A click on the dimmed page behind the form closes it. The form fills the dialog, so a click whose
    // target is the dialog itself landed outside the form.
    dialog.addEventListener('mousedown', function (e) { if (e.target === dialog) close(); });
    // Esc closes it, but not while it is on its way.
    dialog.addEventListener('cancel', function (e) { if (state.sending) e.preventDefault(); });
    dialog.addEventListener('close', function () {
      document.documentElement.style.overflow = '';
      if (state.opener && state.opener.focus) state.opener.focus();
    });
  }

  function count() {
    var n = ui.fields.message.input.value.length;
    ui.count.textContent = n ? n + ' / ' + NOTE_MAX : '';
    ui.count.classList.toggle('near', n > NOTE_MAX * 0.9);
  }

  /** Say what is wrong with one field, or that nothing is. Answers whether it is right. */
  function check(key) {
    var f = ui.fields[key];
    var value = f.input.value.trim();
    var wrong = CHECKS[key] ? CHECKS[key](value) : '';
    f.err.textContent = wrong;
    f.box.classList.toggle('bad', !!wrong);
    f.box.classList.toggle('good', !wrong && !!value && !!CHECKS[key]);
    f.input.setAttribute('aria-invalid', wrong ? 'true' : 'false');
    return !wrong;
  }

  function checkSignals() {
    var wrong = planOf(state.plan).pick === 'one' && state.signals.length !== 1 ? 'Choose the signal you want.' : '';
    ui.signalsErr.textContent = wrong;
    return !wrong;
  }

  function clearSaid() {
    if (state.sending) return;
    ui.said.textContent = '';
    ui.said.classList.remove('bad');
  }

  /** Choose a licence, and draw everything that follows from it. */
  function setPlan(id) {
    var plan = planOf(id);
    var before = planOf(state.plan);
    state.plan = plan.id;

    // Carry the ticked signals over where that makes sense: all four for the full suite, one at most for
    // a single signal, and back to none on leaving the full suite, where nothing was chosen by hand.
    if (plan.pick === 'all') state.signals = SIGNALS.slice();
    else if (before.pick === 'all' && before !== plan) state.signals = [];
    else if (plan.pick === 'one') state.signals = state.signals.slice(0, 1);

    ui.plans.querySelectorAll('.sst-plan').forEach(function (card) {
      var on = card.getAttribute('data-plan') === plan.id;
      card.classList.toggle('on', on);
      card.querySelector('input').checked = on;
    });

    ui.title.textContent = plan.title;
    ui.sub.textContent = plan.id === 'firm'
      ? 'Several desks at one firm. Tell us about yours and we will be in touch.'
      : 'Try any signal for 30 days, with history to back-test. No commitment.';
    ui.go.textContent = plan.send;
    ui.signalsAsk.textContent = plan.ask;
    ui.signalsHint.textContent = plan.hint;
    ui.fields.desks.box.hidden = plan.id !== 'firm';
    drawChips();
    state.signalsAsked = false;
    ui.signalsErr.textContent = '';
    clearSaid();
  }

  function drawChips() {
    var plan = planOf(state.plan);
    var kind = plan.pick === 'one' ? 'radio' : 'checkbox';
    ui.chips.replaceChildren.apply(ui.chips, SIGNALS.map(function (name) {
      var on = state.signals.indexOf(name) !== -1;
      var input = el('input', { type: kind, name: 'signal', value: name, disabled: plan.pick === 'all' });
      input.checked = on;
      var chip = el('label', { class: 'sst-chip' + (on ? ' on' : '') + (plan.pick === 'all' ? ' held' : '') }, [input, el('i', { 'aria-hidden': 'true' }), name]);
      input.addEventListener('change', function () {
        if (kind === 'radio') state.signals = [name];
        else if (input.checked) state.signals = state.signals.concat(name);
        else state.signals = state.signals.filter(function (s) { return s !== name; });
        ui.chips.querySelectorAll('.sst-chip').forEach(function (c) {
          c.classList.toggle('on', c.querySelector('input').checked);
        });
        if (state.signalsAsked) checkSignals();
        clearSaid();
      });
      return chip;
    }));
  }

  function open(planId, signal, opener) {
    if (!dialog) build();
    if (dialog.open) return;
    state.opener = opener || null;

    // A form that has already gone starts again clean. One that was only closed keeps what was typed.
    if (!ui.done.hidden) {
      ui.form.reset();
      Object.keys(ui.fields).forEach(function (key) {
        var f = ui.fields[key];
        f.touched = false; f.err.textContent = ''; f.box.classList.remove('bad', 'good'); f.input.removeAttribute('aria-invalid');
      });
      state.signals = [];
      count();
      ui.done.hidden = true; ui.form.hidden = false; ui.head.hidden = false;
      dialog.setAttribute('aria-labelledby', 'ss-trial-title');
    }

    // What was typed before is kept, but a field left empty does not open with a complaint under it.
    Object.keys(ui.fields).forEach(function (key) {
      var f = ui.fields[key];
      if (f.input.value.trim()) return;
      f.touched = false; f.err.textContent = ''; f.box.classList.remove('bad', 'good'); f.input.removeAttribute('aria-invalid');
    });

    setPlan(planOf(planId).id === planId ? planId : state.plan);
    if (signal && SIGNALS.indexOf(signal) !== -1 && planOf(state.plan).pick !== 'all') {
      state.signals = [signal];
      drawChips();
    }
    busy(false);

    document.documentElement.style.overflow = 'hidden';
    dialog.showModal();
    ui.fields.name.input.focus();
  }

  function close() {
    if (state.sending || !dialog || !dialog.open) return;
    dialog.close();
  }

  function busy(on) {
    state.sending = on;
    ui.go.disabled = on;
    ui.cancel.disabled = on;
    ui.x.disabled = on;
    ui.body.inert = on;   // nothing in the form changes while it is on its way
    if (on) ui.go.replaceChildren(el('span', { class: 'sst-spin', 'aria-hidden': 'true' }), 'Sending\u2026');
    else ui.go.textContent = planOf(state.plan).send;
  }

  function fail(words) {
    busy(false);
    ui.said.textContent = words;
    ui.said.classList.add('bad');
  }

  function send(e) {
    e.preventDefault();
    if (state.sending) return;

    // Every field is checked, so each one that is wrong says so, and the first of them is brought to hand.
    var firstWrong = null;
    Object.keys(CHECKS).forEach(function (key) {
      if (ui.fields[key].box.hidden) return;
      ui.fields[key].touched = true;
      if (!check(key) && !firstWrong) firstWrong = ui.fields[key].input;
    });
    state.signalsAsked = true;
    var signalsRight = checkSignals();
    if (!signalsRight || firstWrong) {
      if (!signalsRight) ui.chips.scrollIntoView({ block: 'center' });
      (signalsRight ? firstWrong : ui.chips.querySelector('input')).focus();
      return;
    }

    var plan = planOf(state.plan);
    var value = function (key) { return ui.fields[key].input.value.trim(); };
    var body = {
      plan: plan.id,
      signals: SIGNALS.filter(function (s) { return state.signals.indexOf(s) !== -1; }),
      name: value('name'), email: value('email'), firm: value('firm'), role: value('role'),
      desks: plan.id === 'firm' ? value('desks') : '',
      message: value('message'),
      page: location.pathname,
      website: ui.trap.value,
    };

    busy(true);
    ui.said.classList.remove('bad');
    ui.said.textContent = '';

    // Give up after twenty seconds: a button that spins for ever tells the person nothing.
    var abort = new AbortController();
    var timer = setTimeout(function () { abort.abort(); }, 20000);
    fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: abort.signal })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (answer) { return { res: res, answer: answer }; });
      })
      .then(function (got) {
        clearTimeout(timer);
        if (got.res.ok && got.answer.ok) return sent(body);
        // The Worker names the field it would not take, in the same words the form uses.
        if (got.res.status === 400 && got.answer.field && ui.fields[got.answer.field]) {
          var f = ui.fields[got.answer.field];
          f.err.textContent = got.answer.error || 'Please check this.';
          f.box.classList.add('bad');
          busy(false);
          f.input.focus();
          return;
        }
        if (got.res.status === 429) return fail('Too many requests from here just now. Please try again in a minute.');
        fail('That did not send. Please try again, or call us on ' + PHONE + '.');
      })
      .catch(function () {
        clearTimeout(timer);
        fail('That did not send. Please check your connection and try again, or call us on ' + PHONE + '.');
      });
  }

  function sent(body) {
    busy(false);
    var first = body.name.split(/\s+/)[0];
    ui.doneTitle.textContent = 'Thank you, ' + first + '.';
    ui.doneSay.replaceChildren('Your request is with us. We will reply to ', el('b', { text: body.email }), '.');
    ui.form.hidden = true;
    ui.head.hidden = true;
    ui.done.hidden = false;
    dialog.setAttribute('aria-labelledby', 'ss-trial-done');
    ui.doneTitle.focus();
  }

  // One listener for the whole page, so a link added later opens the form too.
  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('[data-trial]');
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    if (typeof HTMLDialogElement !== 'function') return;   // a browser without <dialog> follows the link
    e.preventDefault();
    open(link.getAttribute('data-trial'), link.getAttribute('data-trial-signal'), link);
  });

  // For a page, or a test, that wants to open it itself.
  window.SignalShopperTrial = { open: open };
})();
