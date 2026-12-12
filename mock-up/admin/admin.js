// The mock-up of an admin screen: who has an account, what each person can see, the roles the owner gives,
// and the licences firms pay for. Nothing here would go to the site as it is.
//
// It stands in for the sign-in service and the database. Every person, firm, address, date and change below is
// made up. No sign-in, no request to any service, no real account. What you change lasts until the page is reloaded.

(function () {
  var TODAY = new Date(2026, 11, 12); // the day the mock-up was drawn
  var DAY = 86400000;
  var ME = 'owner@example.test';

  // The roles the owner can give, least to most. A role is given by the owner and is never paid for.
  var ROLES = [
    { id: 'none', name: 'No role', line: 'Sees what their licence gives. With no licence, nothing once testing is off.', sees: 'plan', engine: false, admin: false },
    { id: 'guest', name: 'Guest', line: 'Sees everything, as the top licence, until a date you set. For a partner who is not a customer.', sees: 'all', engine: false, admin: false },
    { id: 'team', name: 'Team', line: 'Sees and uses every symbol and signal, as the top licence, and can open the Engine control panel. Never charged.', sees: 'all', engine: true, admin: false },
    { id: 'owner', name: 'Owner', line: 'As Team, and can use this page: give and take roles, manage licences, block accounts.', sees: 'all', engine: true, admin: true },
  ];
  // The licences, as the Store names them. A licence belongs to a firm, and people are put on it.
  var KINDS = [
    { id: 'evaluation', name: 'Evaluation', line: 'Free. Every signal, until a date. For a firm deciding whether to buy.', rank: 2 },
    { id: 'single', name: 'Single signal', line: 'One signal, on every symbol it covers, for the people named.', rank: 1 },
    { id: 'full', name: 'Full suite', line: 'Every signal, for the people named.', rank: 2 },
    { id: 'firm', name: 'Firm-wide', line: 'Every signal, for everyone with a confirmed address at the firm.', rank: 3 },
  ];
  var SIGNALS = ['Pricing Engine', 'Dealer Gamma', 'Probability Zones', 'Volatility Pack'];

  function day(y, m, d) { return new Date(y, m - 1, d); }
  var people = [
    { email: ME, way: 'Google', confirmed: true, joined: day(2026, 11, 2), seen: day(2026, 12, 12), role: 'owner' },
    { email: 'engineer.one@example.test', way: 'Google', confirmed: true, joined: day(2026, 11, 3), seen: day(2026, 12, 12), role: 'team' },
    { email: 'engineer.two@example.test', way: 'Password', confirmed: true, joined: day(2026, 11, 20), seen: day(2026, 12, 10), role: 'team' },
    { email: 'analyst@example.test', way: 'Google', confirmed: true, joined: day(2026, 11, 18), seen: day(2026, 12, 11), role: 'team' },
    { email: 'support@example.test', way: 'Google', confirmed: true, joined: day(2026, 12, 1), seen: day(2026, 12, 9), role: 'team' },
    { email: 'new.hire@example.test', way: '', confirmed: false, joined: null, seen: null, role: 'team', invited: day(2026, 12, 11) },
    { email: 'desk.lead@fund-a.example', way: 'Google', confirmed: true, joined: day(2026, 11, 25), seen: day(2026, 12, 12), role: 'none' },
    { email: 'trader@fund-a.example', way: 'Password', confirmed: true, joined: day(2026, 11, 26), seen: day(2026, 12, 11), role: 'none' },
    { email: 'quant@fund-b.example', way: 'Google', confirmed: true, joined: day(2026, 12, 2), seen: day(2026, 12, 8), role: 'none' },
    { email: 'prospect@fund-c.example', way: 'Google', confirmed: true, joined: day(2026, 12, 5), seen: day(2026, 12, 11), role: 'none' },
    { email: 'head.of.desk@bank-d.example', way: 'Google', confirmed: true, joined: day(2026, 10, 6), seen: day(2026, 12, 12), role: 'none' },
    { email: 'risk@bank-d.example', way: 'Password', confirmed: true, joined: day(2026, 11, 12), seen: day(2026, 12, 7), role: 'none' },
    { email: 'lapsed@fund-e.example', way: 'Google', confirmed: true, joined: day(2026, 8, 30), seen: day(2026, 11, 27), role: 'none' },
    { email: 'partner@data-vendor.example', way: 'Password', confirmed: true, joined: day(2026, 11, 28), seen: day(2026, 12, 6), role: 'guest', until: day(2027, 1, 31) },
    { email: 'old.guest@example.test', way: 'Google', confirmed: true, joined: day(2026, 11, 10), seen: day(2026, 11, 29), role: 'guest', until: day(2026, 11, 30) },
    { email: 'curious.one@example.test', way: 'Google', confirmed: true, joined: day(2026, 12, 9), seen: day(2026, 12, 12), role: 'none' },
    { email: 'curious.two@example.test', way: 'Google', confirmed: true, joined: day(2026, 12, 10), seen: day(2026, 12, 10), role: 'none' },
    { email: 'student@example.test', way: 'Password', confirmed: false, joined: day(2026, 12, 11), seen: day(2026, 12, 11), role: 'none' },
    { email: 'crawler@example.test', way: 'Password', confirmed: true, joined: day(2026, 12, 4), seen: day(2026, 12, 4), role: 'none', blocked: true },
    { email: 'machine@example.test', way: 'Password', confirmed: true, joined: day(2026, 11, 2), seen: day(2026, 12, 12), role: 'none', machine: true },
  ];
  var licences = [
    { id: 'a', name: 'Made-up fund A', kind: 'full', signal: '', start: day(2026, 11, 25), until: day(2027, 11, 25), seats: 5, domain: '', people: ['desk.lead@fund-a.example', 'trader@fund-a.example'] },
    { id: 'b', name: 'Made-up fund B', kind: 'single', signal: 'Dealer Gamma', start: day(2026, 12, 2), until: day(2027, 12, 2), seats: 2, domain: '', people: ['quant@fund-b.example'] },
    { id: 'c', name: 'Made-up fund C', kind: 'evaluation', signal: '', start: day(2026, 12, 5), until: day(2026, 12, 26), seats: 3, domain: '', people: ['prospect@fund-c.example'] },
    { id: 'd', name: 'Made-up bank D', kind: 'firm', signal: '', start: day(2026, 1, 5), until: day(2027, 1, 5), seats: 0, domain: 'bank-d.example', people: [] },
    { id: 'e', name: 'Made-up fund E', kind: 'single', signal: 'Pricing Engine', start: day(2025, 11, 30), until: day(2026, 11, 30), seats: 1, domain: '', people: ['lapsed@fund-e.example'] },
  ];
  var history = [
    { at: day(2026, 12, 11), by: ME, who: 'new.hire@example.test', what: 'Invited as Team', note: 'Starts on Monday' },
    { at: day(2026, 12, 5), by: ME, who: 'Made-up fund C', what: 'Evaluation started, to 26 Dec 2026', note: 'Trial asked for on the Store' },
    { at: day(2026, 12, 4), by: ME, who: 'crawler@example.test', what: 'Blocked', note: 'Read every page in a minute' },
    { at: day(2026, 12, 2), by: ME, who: 'Made-up fund B', what: 'Single signal started, Dealer Gamma, to 2 Dec 2027', note: 'Contract signed' },
    { at: day(2026, 12, 1), by: ME, who: 'support@example.test', what: 'No role to Team', note: '' },
    { at: day(2026, 11, 30), by: 'The clock', who: 'Made-up fund E', what: 'Licence ended', note: 'Reached its date' },
    { at: day(2026, 11, 30), by: 'The clock', who: 'old.guest@example.test', what: 'Guest ended', note: 'Reached its end date' },
    { at: day(2026, 11, 28), by: ME, who: 'partner@data-vendor.example', what: 'Guest until 31 Jan 2027', note: 'Looking at the feed format' },
    { at: day(2026, 11, 25), by: ME, who: 'Made-up fund A', what: 'Full suite started, to 25 Nov 2027', note: 'Contract signed' },
    { at: day(2026, 11, 20), by: ME, who: 'engineer.two@example.test', what: 'No role to Team', note: '' },
    { at: day(2026, 11, 18), by: ME, who: 'analyst@example.test', what: 'No role to Team', note: '' },
  ];

  var VIEWERS = [
    { id: 'out', text: 'Signed out' },
    { id: 'in', text: 'Signed in, not an owner' },
    { id: 'owner', text: 'Owner' },
  ];
  var TABS = [{ id: 'people', text: 'People' }, { id: 'licences', text: 'Licences' }, { id: 'roles', text: 'Roles' }, { id: 'history', text: 'History' }];
  var FILTERS = [
    { id: 'all', text: 'Everyone', test: function () { return true; } },
    { id: 'team', text: 'Team and owners', test: function (p) { return ['team', 'owner'].indexOf(p.role) !== -1; } },
    { id: 'paying', text: 'Customers', test: function (p) { var l = live(p); return Boolean(l) && l.kind !== 'evaluation'; } },
    { id: 'trying', text: 'Evaluating', test: function (p) { var l = live(p); return Boolean(l) && l.kind === 'evaluation'; } },
    { id: 'guests', text: 'Guests', test: function (p) { return p.role === 'guest' && !ended(p); } },
    { id: 'nothing', text: 'No role, no licence', test: function (p) { return plain(p); } },
    { id: 'waiting', text: 'Not signed up yet', test: function (p) { return !p.joined; } },
    { id: 'blocked', text: 'Blocked', test: function (p) { return Boolean(p.blocked); } },
  ];

  var asked = new URLSearchParams(location.search);
  function among(list, id, otherwise) { return list.some(function (one) { return one.id === id; }) ? id : otherwise; }
  var state = {
    as: among(VIEWERS, asked.get('as'), 'owner'),
    tab: among(TABS, asked.get('tab'), 'people'),
    filter: 'all', q: '', testing: true,
    open: asked.get('open') || '', // the person whose panel is open
    draft: null, // what the person's panel holds before it is saved
    lic: asked.get('lic') || '', // the licence whose panel is open
    ldraft: null, // what the licence's panel holds before it is saved
    picked: {}, // people ticked in the list
    box: asked.get('box') || '', // a dialog: 'add', 'testing', 'owner', 'block', 'lic-add', 'lic-end'
    said: '', oops: false,
  };
  var listeners = [];

  function esc(text) { return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function date(d) { return d ? d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== TODAY.getFullYear() ? ' ' + d.getFullYear() : '') : ''; }
  function full(d) { return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  function ago(d) {
    if (!d) return 'Never';
    var days = Math.round((TODAY - d) / DAY);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 14 ? days + ' days ago' : date(d);
  }
  function stamp(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function unstamp(text) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || ''); return m ? day(+m[1], +m[2], +m[3]) : null; }
  function later(days) { return new Date(TODAY.getTime() + days * DAY); }
  function isEmail(text) { return /^[^@\s<>"']+@[^@\s<>"']+\.[a-z]{2,}$/.test(text); }

  function role(id) { return ROLES.filter(function (one) { return one.id === id; })[0]; }
  function kind(id) { return KINDS.filter(function (one) { return one.id === id; })[0]; }
  function person(email) { return people.filter(function (one) { return one.email === email; })[0]; }
  function licence(id) { return licences.filter(function (one) { return one.id === id; })[0]; }
  function ended(p) { return p.role === 'guest' && p.until && p.until < TODAY; }
  function over(l) { return l.until < TODAY; }
  function left(l) { return Math.round((l.until - TODAY) / DAY); }
  function named(l, p) { return l.people.indexOf(p.email) !== -1; }
  // A licence covers the people named on it. A firm-wide one also covers every confirmed address at the firm.
  function covers(l, p) { return named(l, p) || (l.kind === 'firm' && Boolean(l.domain) && p.email.split('@')[1] === l.domain); }
  function covered(l) { return people.filter(function (p) { return covers(l, p); }); }
  // The licence that counts for a person: the largest one still running, or else the one that ended last.
  function licenceOf(p) {
    var mine = licences.filter(function (l) { return covers(l, p); });
    var running = mine.filter(function (l) { return !over(l); }).sort(function (a, b) { return kind(b.kind).rank - kind(a.kind).rank; });
    return running[0] || mine.sort(function (a, b) { return b.until - a.until; })[0] || null;
  }
  function live(p) { var l = licenceOf(p); return l && !over(l) && !p.machine ? l : null; }
  function label(l) { return kind(l.kind).name + (l.kind === 'single' ? ', ' + l.signal : ''); }
  function plain(p) { return Boolean(p.joined) && !p.blocked && !p.machine && !live(p) && (p.role === 'none' || ended(p)); }
  function engine(p) { return !p.blocked && !p.machine && Boolean(p.joined) && p.confirmed && Boolean(role(p.role).engine); }
  function owners() { return people.filter(function (p) { return p.role === 'owner' && !p.blocked; }); }

  // What a person can see, and why. This is the one rule the whole screen shows.
  function sees(p) {
    if (p.machine) return { text: 'Sends the feeds', why: 'The machine’s own account. It is set up in the database, not here.', kind: 'machine' };
    if (p.blocked) return { text: 'Nothing', why: 'Blocked. This account cannot read anything, whatever else it holds.', kind: 'off' };
    if (!p.joined) return { text: 'Not signed up yet', why: 'Gets what it was given the moment this address signs in and is confirmed.', kind: 'wait' };
    if (!p.confirmed) return { text: 'Nothing', why: 'The email is not confirmed, so the account counts for nothing.', kind: 'off' };
    var r = role(p.role);
    if (r.sees === 'all' && !ended(p)) {
      return { text: 'Everything', why: p.role === 'guest' ? 'Guest until ' + full(p.until) + '.' : 'From the role ' + r.name + '. Not charged.', kind: 'all' };
    }
    var l = licenceOf(p);
    if (l && !over(l)) {
      var from = 'From ' + l.name + '’s licence: ' + kind(l.kind).name + ', to ' + full(l.until) + '.';
      return l.kind === 'single' ? { text: l.signal + ' only', why: from, kind: 'some' } : { text: 'Everything', why: from, kind: 'all' };
    }
    var gone = l ? l.name + '’s licence ended on ' + full(l.until) + '.' : ended(p) ? 'Their time as a guest ended on ' + full(p.until) + '.' : 'No role and no licence.';
    if (state.testing) return { text: 'Everything', why: 'Only because testing is on. ' + gone, kind: 'test' };
    return { text: 'Nothing', why: gone, kind: 'off' };
  }
  function roleTag(p) {
    if (p.machine) return '<span class="tag">Machine</span>';
    if (ended(p)) return '<span class="tag">Guest, ended</span>';
    var r = role(p.role);
    if (p.role === 'none') return '<span class="muted">No role</span>';
    return '<span class="tag role-' + r.id + '">' + r.name + (p.role === 'guest' ? ' to ' + date(p.until) : '') + '</span>';
  }
  function runs(l) {
    if (over(l)) return '<span class="tag ended">Ended ' + date(l.until) + '</span>';
    var d = left(l);
    return full(l.until) + (d <= 30 ? ' <span class="tag soon">' + (d === 0 ? 'ends today' : d + ' days left') + '</span>' : '');
  }

  function log(who, what, note) { history.unshift({ at: TODAY, by: ME, who: who, what: what, note: note || '' }); }
  function say(text, oops) { state.said = text; state.oops = Boolean(oops); }
  function address(extra) {
    var url = new URL(location.href);
    url.search = '';
    url.searchParams.set('as', state.as);
    url.searchParams.set('tab', state.tab);
    Object.keys(extra || {}).forEach(function (key) { url.searchParams.set(key, extra[key]); });
    return url.href;
  }

  // ---- the header and the mock-up's own bar ---------------------------------------------------------------------
  window.MOCK = {
    who: function () { return { email: state.as === 'out' ? '' : state.as === 'owner' ? ME : 'reader@example.test', listed: state.as === 'owner', admin: state.as === 'owner' }; },
    firstName: function () { return 'My Signals'; },
    onChange: function (draw) { listeners.push(draw); },
    signIn: function () { state.as = 'in'; render(); },
    signOut: function () { state.as = 'out'; render(); },
  };
  window.MOCK_HEADER = {
    home: '../shape/other.html?page=front', account: '../shape/other.html?page=account', trial: '../shape/store.html#licences',
    logo: '../../assets/logo-mark.svg',
    links: function () {
      return [
        { id: 'my', text: 'My Signals', href: '../shape/my.html', for: 'in' },
        { id: 'symbols', text: 'Symbols', href: '../shape/symbols.html' },
        { id: 'providers', text: 'Providers', href: '../shape/providers.html' },
        { id: 'store', text: 'Store', href: '../shape/store.html' },
        { id: 'host', text: 'For providers', href: '../shape/other.html?page=host', cls: 'sh-apart' },
        { id: 'engine', text: 'Engine', href: '../shape/other.html?page=engine', for: 'listed' },
        { id: 'admin', text: 'Admin', href: 'index.html', for: 'admin' }, // real: /admin/, shown only once the database says this account is an owner
      ];
    },
  };

  var bar = document.createElement('div');
  bar.className = 'mock-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Mock-up controls');
  function drawBar() {
    bar.innerHTML =
      '<div class="mock-row"><b class="mock-tag">Mock-up controls</b><span class="mock-not">Not part of the site.<span class="mock-more"> Every person, firm, address and date below is made up. Changes last until you reload.</span></span></div>' +
      '<div class="mock-row"><span class="mock-label">See as</span><span class="mock-set">' + VIEWERS.map(function (one) {
        return '<button type="button" data-do="as" data-id="' + one.id + '" aria-pressed="' + (one.id === state.as) + '">' + one.text + '</button>';
      }).join('') + '</span></div>';
    document.documentElement.style.paddingTop = bar.offsetHeight + 'px';
  }

  // ---- People -----------------------------------------------------------------------------------------------------
  function shownPeople() {
    var test = FILTERS.filter(function (one) { return one.id === state.filter; })[0].test;
    var q = state.q.trim().toLowerCase();
    return people.filter(function (p) { return test(p) && (!q || p.email.indexOf(q) !== -1); });
  }
  function pickedList() { return Object.keys(state.picked).filter(function (email) { return state.picked[email] && person(email); }); }

  function drawPeople() {
    var list = shownPeople();
    var picked = pickedList();
    var lose = people.filter(plain);
    var out = '';
    out += '<div class="card rule ' + (state.testing ? 'on' : 'off') + '"><div><b>' + (state.testing ? 'Testing is on.' : 'Testing is off.') + '</b> ' +
      (state.testing
        ? 'Anyone who signs in sees everything, whatever this page says. Roles and licences decide once you turn testing off.'
        : 'Only a role or a licence lets a person see the signals. ' + lose.length + ' people with neither see nothing.') +
      '</div><button type="button" data-do="box" data-id="testing">' + (state.testing ? 'Turn testing off' : 'Turn testing on') + '</button></div>';
    out += '<div class="tools"><div class="chips" role="group" aria-label="Show">' + FILTERS.map(function (one) {
      return '<button type="button" class="chip" data-do="filter" data-id="' + one.id + '" aria-pressed="' + (one.id === state.filter) + '">' + one.text + ' <b>' + people.filter(one.test).length + '</b></button>';
    }).join('') + '</div><span class="grow"></span>' +
      '<input type="search" id="q" placeholder="Find an email" aria-label="Find an email" value="' + esc(state.q) + '">' +
      '<button type="button" class="button primary" data-do="box" data-id="add">Add people</button></div>';
    if (picked.length) {
      out += '<div class="card bulk"><b>' + picked.length + ' picked</b><label for="bulk-role">Give them</label><select id="bulk-role">' +
        ROLES.filter(function (r) { return r.id !== 'owner' && r.id !== 'guest'; }).map(function (r) { return '<option value="' + r.id + '">' + r.name + '</option>'; }).join('') +
        '</select><button type="button" data-do="bulk">Apply</button><button type="button" data-do="unpick">Clear</button>' +
        '<span class="muted">Owner and Guest are given one person at a time.</span></div>';
    }
    out += '<div class="list" role="table" aria-label="People"><div class="row head" role="row"><span></span><span role="columnheader">Person</span><span role="columnheader">Role</span><span role="columnheader">Licence</span><span role="columnheader">Can see now</span><span role="columnheader">Last seen</span></div>';
    out += list.map(function (p) {
      var s = sees(p);
      var l = p.machine ? null : licenceOf(p);
      var fixed = p.machine || p.email === ME;
      return '<div class="row' + (p.email === state.open ? ' open' : '') + '" role="row">' +
        '<span class="tick">' + (fixed ? '' : '<input type="checkbox" data-pick="' + esc(p.email) + '" aria-label="Pick ' + esc(p.email) + '"' + (state.picked[p.email] ? ' checked' : '') + '>') + '</span>' +
        '<span class="who" role="cell"><button type="button" class="name" data-do="open" data-id="' + esc(p.email) + '">' + esc(p.email) + '</button>' +
          '<small>' + (p.email === ME ? 'You. ' : '') + (p.joined ? p.way + ', joined ' + date(p.joined) : 'Invited ' + date(p.invited)) +
          (p.joined && !p.confirmed ? ' · <em>email not confirmed</em>' : '') + (p.blocked ? ' · <em>blocked</em>' : '') + '</small></span>' +
        '<span class="c-role" role="cell">' + roleTag(p) + '</span>' +
        '<span class="c-plan" role="cell">' + (l ? '<button type="button" class="link" data-do="lic-go" data-id="' + l.id + '">' + esc(l.name) + '</button><small>' + label(l) + (over(l) ? ', ended' : '') + '</small>' : '<span class="muted">None</span>') + '</span>' +
        '<span class="c-sees" role="cell"><span class="sees ' + s.kind + '">' + esc(s.text) + '</span><small>' + esc(s.why) + '</small></span>' +
        '<span class="c-seen muted" role="cell">' + ago(p.seen) + '</span></div>';
    }).join('');
    out += list.length ? '' : '<p class="none">Nobody matches. <button type="button" data-do="clear">Show everyone</button></p>';
    out += '</div><p class="muted foot">' + people.length + ' accounts and invitations.</p>';
    return out;
  }

  // The panel for one person: what they hold, and the form that changes it.
  function drawPanel() {
    var p = person(state.open);
    if (!p) return '';
    var d = state.draft;
    var s = sees(p);
    var l = p.machine ? null : licenceOf(p);
    var self = p.email === ME;
    var last = p.role === 'owner' && owners().length === 1;
    var locked = p.machine || self;
    var changed = !locked && (d.role !== (ended(p) ? 'none' : p.role) || (d.role === 'guest' && String(d.until) !== String(p.until ? stamp(p.until) : '')));
    var out = '<aside class="panel" aria-label="' + esc(p.email) + '"><div class="panel-head"><h2>' + esc(p.email) + '</h2><button type="button" class="close" data-do="close" aria-label="Close">×</button></div>';
    out += '<dl class="facts"><div><dt>Signs in with</dt><dd>' + (p.joined ? p.way : 'Not signed up yet') + '</dd></div><div><dt>Email</dt><dd>' + (p.joined ? (p.confirmed ? 'Confirmed' : 'Not confirmed') : 'Invited ' + date(p.invited)) + '</dd></div><div><dt>Joined</dt><dd>' + (p.joined ? full(p.joined) : 'Not yet') + '</dd></div><div><dt>Last seen</dt><dd>' + ago(p.seen) + '</dd></div><div><dt>Engine panel</dt><dd>' + (p.machine ? 'Sends to it' : engine(p) ? 'Yes' : 'No') + '</dd></div></dl>';
    out += '<div class="now"><span class="sees ' + s.kind + '">Can see now: ' + esc(s.text.charAt(0).toLowerCase() + s.text.slice(1)) + '</span><p>' + esc(s.why) + '</p></div>';
    if (p.machine) {
      out += '<p class="why">This is the machine’s account. It sends the feeds and the Engine’s files. It is set up in the database and is not changed from this page.</p>';
    } else {
      out += '<fieldset' + (self ? ' disabled' : '') + '><legend>Role</legend>' + ROLES.map(function (r) {
        return '<label class="choice' + (d.role === r.id ? ' chosen' : '') + '"><input type="radio" name="role" value="' + r.id + '"' + (d.role === r.id ? ' checked' : '') + '><span><b>' + r.name + '</b><small>' + r.line + '</small></span></label>';
      }).join('') + '</fieldset>';
      if (self) out += '<p class="why">You cannot change your own role. Another owner does it.' + (last ? ' You are the only owner.' : '') + '</p>';
      if (d.role === 'guest' && !self) {
        out += '<div class="until"><label for="until">Ends on</label><input type="date" id="until" value="' + esc(d.until) + '" min="' + stamp(TODAY) + '">' +
          [7, 14, 30].map(function (n) { return '<button type="button" data-do="days" data-id="' + n + '">' + n + ' days</button>'; }).join('') + '</div>';
      }
      if (!self) {
        out += '<label class="note" for="note">Note, kept in History<textarea id="note" rows="2" placeholder="Why, in a few words">' + esc(d.note) + '</textarea></label>';
        out += '<div class="acts"><button type="button" class="button primary" data-do="save"' + (changed ? '' : ' disabled') + '>Save the change</button><button type="button" data-do="close">Cancel</button></div>';
      }
      // The licence that covers this person, and a way on to one or off it.
      var others = licences.filter(function (one) { return !over(one) && !covers(one, p); });
      out += '<div class="part"><h3>Licence</h3>';
      if (l) {
        out += '<p><button type="button" class="link" data-do="lic-go" data-id="' + l.id + '">' + esc(l.name) + '</button>: ' + label(l) + '. ' + (over(l) ? 'Ended ' + full(l.until) + '.' : 'Runs to ' + full(l.until) + '.') + '</p>';
        out += named(l, p) ? '<button type="button" data-do="lic-off" data-id="' + l.id + '">Take off this licence</button>' : '<p class="why">Covered because their address is at ' + esc(l.domain) + '.</p>';
      } else {
        out += '<p class="why">On no licence.</p>';
      }
      if (others.length) {
        out += '<div class="until"><label for="put">Put on</label><select id="put">' + others.map(function (one) { return '<option value="' + one.id + '">' + esc(one.name) + ', ' + label(one) + '</option>'; }).join('') + '</select><button type="button" data-do="lic-put">Add</button></div>';
      }
      out += '</div>';
      if (!self) {
        out += '<div class="part danger"><h3>Block</h3><p>' + (p.blocked ? 'This account is blocked. It reads nothing.' : 'A blocked account reads nothing, whatever role or licence it holds. It can be unblocked.') + '</p><button type="button" data-do="' + (p.blocked ? 'unblock' : 'box') + '" data-id="block">' + (p.blocked ? 'Unblock' : 'Block this account') + '</button></div>';
      }
    }
    return out + past(p.email) + '</aside>';
  }
  function past(who) {
    var mine = history.filter(function (h) { return h.who === who; });
    return '<div class="part"><h3>History</h3>' + (mine.length ? '<ul class="past-list">' + mine.map(function (h) {
      return '<li><b>' + esc(h.what) + '</b><small>' + full(h.at) + ', by ' + esc(h.by === ME ? 'you' : h.by) + (h.note ? '. ' + esc(h.note) : '') + '</small></li>';
    }).join('') + '</ul>' : '<p class="muted">No change has been made here.</p>') + '</div>';
  }

  // ---- Licences ---------------------------------------------------------------------------------------------------
  function drawLicences() {
    var soon = licences.filter(function (l) { return !over(l) && left(l) <= 30; });
    var out = '<p class="lead">A licence belongs to a firm. It says what the firm bought and until when, and the people on it see what it gives. It is switched on here once the contract is signed. This page takes no payment and holds no card or invoice.</p>';
    if (soon.length) {
      out += '<div class="card rule on"><div><b>' + soon.length + (soon.length === 1 ? ' licence ends' : ' licences end') + ' within 30 days.</b> A licence ends by itself on its date. Move the date when the firm renews.</div></div>';
    }
    out += '<div class="tools"><span class="grow"></span><button type="button" class="button primary" data-do="box" data-id="lic-add">Add a licence</button></div>';
    out += '<div class="list lics" role="table" aria-label="Licences"><div class="row head" role="row"><span role="columnheader">Firm</span><span role="columnheader">Licence</span><span role="columnheader">People</span><span role="columnheader">Started</span><span role="columnheader">Runs to</span></div>';
    out += licences.map(function (l) {
      var on = covered(l);
      return '<div class="row' + (l.id === state.lic ? ' open' : '') + (over(l) ? ' dim' : '') + '" role="row">' +
        '<span role="cell"><button type="button" class="name" data-do="lic-open" data-id="' + l.id + '">' + esc(l.name) + '</button>' + (l.kind === 'firm' && l.domain ? '<small>Everyone at ' + esc(l.domain) + '</small>' : '') + '</span>' +
        '<span role="cell">' + kind(l.kind).name + (l.kind === 'single' ? '<small>' + l.signal + '</small>' : '') + '</span>' +
        '<span class="c-on" role="cell">' + on.length + (l.kind === 'firm' ? '' : ' of ' + l.seats) + '<small class="only-phone">people</small></span>' +
        '<span class="muted c-start" role="cell">' + full(l.start) + '</span>' +
        '<span class="c-runs" role="cell">' + runs(l) + '</span></div>';
    }).join('') + '</div>';
    out += '<div class="section-head"><h2>What each licence opens</h2><p>As the Store names them. Prices are on the Store.</p></div><div class="roles">' + KINDS.map(function (k) {
      var count = licences.filter(function (l) { return l.kind === k.id && !over(l); }).length;
      return '<div class="card role-card"><div class="role-head"><h2>' + k.name + '</h2><span class="muted">' + count + ' running</span></div><p>' + k.line + '</p></div>';
    }).join('') + '</div>';
    return out;
  }

  function drawLicencePanel() {
    var l = licence(state.lic);
    if (!l) return '';
    var d = state.ldraft;
    var on = covered(l);
    var changed = d.kind !== l.kind || (d.kind === 'single' && d.signal !== l.signal) || d.until !== stamp(l.until) || (d.kind !== 'firm' && Number(d.seats) !== l.seats) || (d.kind === 'firm' && (!l.domain || d.domain.trim().toLowerCase() !== l.domain));
    var out = '<aside class="panel" aria-label="' + esc(l.name) + '"><div class="panel-head"><h2>' + esc(l.name) + '</h2><button type="button" class="close" data-do="close" aria-label="Close">×</button></div>';
    out += '<div class="now"><span class="sees ' + (over(l) ? 'off' : 'all') + '">' + (over(l) ? 'Ended' : 'Running') + ': ' + label(l) + '</span><p>Started ' + full(l.start) + '. ' + (over(l) ? 'Ended ' + full(l.until) + '. The people on it see nothing from it.' : 'Runs to ' + full(l.until) + ', ' + left(l) + ' days from now.') + '</p></div>';
    out += '<fieldset><legend>Licence</legend>' + KINDS.map(function (k) {
      return '<label class="choice' + (d.kind === k.id ? ' chosen' : '') + '"><input type="radio" name="kind" value="' + k.id + '"' + (d.kind === k.id ? ' checked' : '') + '><span><b>' + k.name + '</b><small>' + k.line + '</small></span></label>';
    }).join('') + '</fieldset>';
    if (d.kind === 'single') {
      out += '<div class="until"><label for="signal">Signal</label><select id="signal">' + SIGNALS.map(function (one) { return '<option' + (one === d.signal ? ' selected' : '') + '>' + one + '</option>'; }).join('') + '</select></div>';
    }
    out += '<div class="until"><label for="luntil">Runs to</label><input type="date" id="luntil" value="' + esc(d.until) + '">' + (d.kind === 'evaluation'
      ? [14, 30].map(function (n) { return '<button type="button" data-do="ldays" data-id="' + n + '">' + n + ' days</button>'; }).join('')
      : '<button type="button" data-do="lyear">One more year</button>') + '</div>';
    out += d.kind === 'firm'
      ? '<label class="note" for="domain">Covers everyone with a confirmed address at<input type="text" id="domain" value="' + esc(d.domain) + '" placeholder="firm.example" autocapitalize="none" spellcheck="false"></label>'
      : '<div class="until"><label for="seats">People allowed</label><input type="number" id="seats" min="1" max="500" value="' + esc(d.seats) + '"></div>';
    out += '<label class="note" for="lnote">Note, kept in History<textarea id="lnote" rows="2" placeholder="Why, in a few words">' + esc(d.note) + '</textarea></label>';
    out += '<div class="acts"><button type="button" class="button primary" data-do="lsave"' + (changed ? '' : ' disabled') + '>Save the change</button><button type="button" data-do="close">Cancel</button></div>';
    out += '<div class="part"><h3>People on it, ' + on.length + (l.kind === 'firm' ? '' : ' of ' + l.seats) + '</h3>' + (on.length ? '<ul class="on-list">' + on.map(function (p) {
      return '<li><button type="button" class="link" data-do="open-from" data-id="' + esc(p.email) + '">' + esc(p.email) + '</button>' +
        (named(l, p) ? '<button type="button" data-do="lic-drop" data-id="' + esc(p.email) + '">Take off</button>' : '<small>by address</small>') + '</li>';
    }).join('') + '</ul>' : '<p class="muted">Nobody yet.</p>') +
      '<div class="until"><label for="lperson">Add</label><input type="text" id="lperson" value="' + esc(d.add) + '" placeholder="someone@firm.example" autocapitalize="none" spellcheck="false"><button type="button" data-do="lic-name">Add</button></div>' +
      '<p class="why">A person who has not signed up is covered the moment they sign in with that address and it is confirmed.</p></div>';
    if (!over(l)) {
      out += '<div class="part danger"><h3>End it now</h3><p>The people on it stop seeing what it gives today. Use this when a contract is ended early.</p><button type="button" data-do="box" data-id="lic-end">End this licence</button></div>';
    }
    return out + past(l.name) + '</aside>';
  }

  // ---- Roles and History ------------------------------------------------------------------------------------------
  function drawRoles() {
    var cols = [['Signals and symbols', function (r) { return r.sees === 'all' ? 'Everything' : 'Their licence’s'; }], ['Engine panel', function (r) { return r.engine ? 'Yes' : 'No'; }], ['This page', function (r) { return r.admin ? 'Yes' : 'No'; }], ['Charged', function (r) { return r.id === 'none' ? 'By their licence' : 'Never'; }]];
    return '<p class="lead">A role is something you give. A licence is something a firm pays for. A person can see whatever the larger of the two gives them.</p>' +
      '<div class="roles">' + ROLES.map(function (r) {
        var count = people.filter(function (p) { return p.role === r.id && !ended(p) && !p.machine; }).length;
        return '<div class="card role-card"><div class="role-head"><h2>' + r.name + '</h2><button type="button" class="link" data-do="filter-go" data-id="' + (r.id === 'guest' ? 'guests' : r.id === 'none' ? 'nothing' : 'team') + '">' + count + (count === 1 ? ' person' : ' people') + '</button></div><p>' + r.line + '</p><dl>' +
          cols.map(function (c) { var v = c[1](r); return '<div><dt>' + c[0] + '</dt><dd class="' + (v === 'Yes' || v === 'Everything' ? 'yes' : '') + '">' + v + '</dd></div>'; }).join('') + '</dl></div>';
      }).join('') + '</div>' +
      '<div class="card notes"><h2>Rules this page keeps</h2><ul>' +
      '<li>There is always at least one owner. The last owner cannot be changed or blocked.</li>' +
      '<li>You cannot change your own role. Another owner does it.</li>' +
      '<li>Making someone an owner asks you to confirm, and says what they will be able to do.</li>' +
      '<li>The Engine control panel opens for the team and the owners, and for nobody else. A guest and a customer never see it.</li>' +
      '<li>A role or a licence given to an address that has not signed up waits for it. It counts only once the email is confirmed.</li>' +
      '<li>A guest’s time and a licence both end by themselves on their date. Nothing has to be remembered.</li>' +
      '<li>A licence never holds more people than it allows.</li>' +
      '<li>Blocked beats everything: a blocked account reads nothing, whatever role or licence it holds.</li>' +
      '<li>Every change is written in History with who made it, when, and the note you gave.</li></ul></div>';
  }

  function drawHistory() {
    return '<p class="lead">Every change made on this page, newest first. It cannot be edited.</p><div class="list hist" role="table" aria-label="History">' +
      '<div class="row head" role="row"><span role="columnheader">When</span><span role="columnheader">Person or firm</span><span role="columnheader">Change</span><span role="columnheader">By</span><span role="columnheader">Note</span></div>' +
      history.map(function (h) {
        var firm = licences.filter(function (l) { return l.name === h.who; })[0];
        var who = person(h.who) ? '<button type="button" class="name" data-do="open-from" data-id="' + esc(h.who) + '">' + esc(h.who) + '</button>'
          : firm ? '<button type="button" class="name" data-do="lic-go" data-id="' + firm.id + '">' + esc(h.who) + '</button>' : esc(h.who);
        return '<div class="row" role="row"><span class="muted" role="cell">' + full(h.at) + '</span><span role="cell">' + who + '</span><span role="cell">' + esc(h.what) + '</span><span class="muted" role="cell">' + esc(h.by === ME ? 'You' : h.by) + '</span><span class="muted" role="cell">' + esc(h.note) + '</span></div>';
      }).join('') + '</div>';
  }

  // ---- dialogs ----------------------------------------------------------------------------------------------------
  function drawBox() {
    var p = person(state.open);
    var l = licence(state.lic);
    var body = '';
    if (state.box === 'add') {
      body = '<h2>Add people</h2><p>Give a role to people by email, before or after they sign up. A person who has not signed up gets the role the moment they sign in with that address and it is confirmed.</p>' +
        '<label for="add-emails">Emails, one on a line</label><textarea id="add-emails" rows="4" placeholder="someone@example.test"></textarea>' +
        '<label for="add-role">Role</label><select id="add-role">' + ['team', 'guest'].map(role).map(function (r) { return '<option value="' + r.id + '">' + r.name + '</option>'; }).join('') + '</select>' +
        '<p class="muted">A guest added here is a guest for 14 days. Change the date on their own panel. A customer is added on their firm’s licence instead. No email is sent by this page.</p>' +
        '<p class="bad" id="add-said" role="alert"></p><div class="acts"><button type="button" class="button primary" data-do="add">Add</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else if (state.box === 'lic-add') {
      body = '<h2>Add a licence</h2><p>For a firm whose contract is signed, or one you are letting evaluate. You add the people next.</p>' +
        '<label for="la-name">Firm</label><input type="text" id="la-name" placeholder="The firm’s name">' +
        '<label for="la-kind">Licence</label><select id="la-kind">' + KINDS.map(function (k) { return '<option value="' + k.id + '">' + k.name + '</option>'; }).join('') + '</select>' +
        '<label for="la-signal">Signal, for a single signal licence</label><select id="la-signal">' + SIGNALS.map(function (one) { return '<option>' + one + '</option>'; }).join('') + '</select>' +
        '<p class="muted">An evaluation runs 14 days and the others one year, from today. Change the date on the licence’s own panel.</p>' +
        '<p class="bad" id="la-said" role="alert"></p><div class="acts"><button type="button" class="button primary" data-do="lic-make">Add the licence</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else if (state.box === 'lic-end' && l) {
      var on = covered(l);
      body = '<h2>End ' + esc(l.name) + '’s licence today?</h2><p>' + (on.length ? '<b>' + on.length + (on.length === 1 ? ' person stops' : ' people stop') + ' seeing what it gives:</b>' : 'Nobody is on it.') + '</p>' +
        (on.length ? '<ul class="lose">' + on.map(function (one) { return '<li>' + esc(one.email) + '</li>'; }).join('') + '</ul>' : '') +
        '<p class="muted">Their accounts stay. You can start the licence again by moving its date.</p><div class="acts"><button type="button" class="button primary" data-do="lic-end">End the licence</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else if (state.box === 'testing') {
      var lose = people.filter(plain);
      body = state.testing
        ? '<h2>Turn testing off?</h2><p>From then on, only a role or a licence lets a person see the signals. <b>' + lose.length + ' people would see nothing:</b></p><ul class="lose">' + lose.map(function (one) { return '<li>' + esc(one.email) + '</li>'; }).join('') + '</ul><p class="muted">Give any of them a role or a licence first if they should keep reading. You can turn testing on again.</p><div class="acts"><button type="button" class="button primary" data-do="testing">Turn testing off</button><button type="button" data-do="unbox">Cancel</button></div>'
        : '<h2>Turn testing on?</h2><p>Anyone who signs in will see everything again, whatever role or licence they hold.</p><div class="acts"><button type="button" class="button primary" data-do="testing">Turn testing on</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else if (state.box === 'owner' && p) {
      body = '<h2>Make ' + esc(p.email) + ' an owner?</h2><p>An owner can do everything you can on this page: give and take any role, yours included, manage licences, block accounts, and turn testing on and off.</p><div class="acts"><button type="button" class="button primary" data-do="save-sure">Make them an owner</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else if (state.box === 'block' && p) {
      body = '<h2>Block ' + esc(p.email) + '?</h2><p>They will read nothing from now on, whatever role or licence they hold. You can unblock them.</p><div class="acts"><button type="button" class="button primary" data-do="block">Block</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else { return ''; }
    return '<div class="veil" data-do="unbox"></div><div class="box" role="dialog" aria-modal="true">' + body + '</div>';
  }

  function render() {
    try { window.history.replaceState(null, '', address()); } catch (error) { /* a browser that will not rewrite a file's address */ }
    drawBar();
    listeners.forEach(function (draw) { draw(); });
    var app = document.getElementById('app');
    var keep = document.activeElement && document.activeElement.id;
    if (state.as === 'out') {
      app.innerHTML = '<div class="card gate"><h1>Admin</h1><p>Sign in to go on. The real page sends a signed-out person to the sign-in page and brings them back.</p><button type="button" class="button primary" data-do="as" data-id="owner">Sign in as the owner</button></div>';
      return;
    }
    if (state.as === 'in') {
      app.innerHTML = '<div class="card gate"><h1>Admin</h1><p>This page is for SignalShopper’s owners. This account is not one.</p><p class="muted">The header shows no Admin link to this person, and the database gives this page nothing for them: no list, no change. Signed in is not let in.</p><a class="button" href="../shape/my.html?as=in">Go to My Signals</a></div>';
      return;
    }
    var side = state.open ? drawPanel() : state.lic ? drawLicencePanel() : '';
    var pane = state.tab === 'people' ? drawPeople() : state.tab === 'licences' ? drawLicences() : state.tab === 'roles' ? drawRoles() : drawHistory();
    app.innerHTML = '<div class="top"><h1>Admin</h1><span class="what">Who has an account, what each person can see, the roles you give and the licences firms hold.</span><span class="grow"></span><span class="made-up">Made-up people and firms</span></div>' +
      '<div class="tabs" role="tablist">' + TABS.map(function (t) { return '<button type="button" role="tab" data-do="tab" data-id="' + t.id + '" aria-selected="' + (t.id === state.tab) + '">' + t.text + '</button>'; }).join('') + '</div>' +
      (state.said ? '<p class="said' + (state.oops ? ' oops' : '') + '" role="status">' + esc(state.said) + '</p>' : '') +
      '<div class="main' + (side ? ' with-panel' : '') + '"><div class="pane">' + pane + '</div>' + side + '</div>' + drawBox();
    if (keep === 'q') { var q = document.getElementById('q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  }

  // ---- what the buttons do ----------------------------------------------------------------------------------------
  function open(email) {
    var p = person(email);
    if (!p) return;
    state.open = email;
    state.lic = '';
    state.draft = { role: ended(p) ? 'none' : p.role, until: p.until && !ended(p) ? stamp(p.until) : stamp(later(14)), note: '' };
  }
  function openLicence(id) {
    var l = licence(id);
    if (!l) return;
    state.lic = id;
    state.open = '';
    state.ldraft = { kind: l.kind, signal: l.signal || SIGNALS[0], until: stamp(l.until), seats: String(l.seats || 5), domain: l.domain, note: '', add: '' };
  }
  function save() {
    var p = person(state.open);
    var d = state.draft;
    var was = ended(p) ? 'Guest, ended' : role(p.role).name;
    var until = d.role === 'guest' ? unstamp(d.until) : null;
    if (d.role === 'guest' && (!until || until < TODAY)) { say('Pick an end date that is today or later.', true); return; }
    p.role = d.role;
    p.until = until;
    var what = d.role === 'guest' ? 'Guest until ' + full(until) : was + ' to ' + role(d.role).name;
    log(p.email, what, d.note);
    say(p.email + ': ' + what + '.');
    state.box = '';
    open(p.email);
  }
  function saveLicence() {
    var l = licence(state.lic);
    var d = state.ldraft;
    var until = unstamp(d.until);
    var seats = Math.round(Number(d.seats));
    var domain = d.domain.trim().toLowerCase().replace(/^@/, '');
    if (!until) { say('Pick the date the licence runs to.', true); return; }
    if (d.kind === 'firm' && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) { say('Write the firm’s address, like firm.example.', true); return; }
    if (d.kind !== 'firm' && !(seats >= 1 && seats <= 500)) { say('People allowed is a number from 1 to 500.', true); return; }
    if (d.kind !== 'firm' && seats < l.people.length) { say(l.people.length + ' people are on it. Take some off first, or allow more.', true); return; }
    var parts = [];
    var before = label(l);
    var wasOver = over(l);
    if (d.kind !== l.kind || (d.kind === 'single' && d.signal !== l.signal)) { l.kind = d.kind; l.signal = d.kind === 'single' ? d.signal : ''; parts.push(before + ' to ' + label(l)); }
    if (stamp(until) !== stamp(l.until)) { l.until = until; parts.push((wasOver && !over(l) ? 'Started again, runs to ' : 'Runs to ') + full(until)); }
    if (l.kind === 'firm') { if (domain !== l.domain) { l.domain = domain; parts.push('Covers everyone at ' + domain); } }
    else { if (l.domain) l.domain = ''; if (seats !== l.seats) { parts.push('People allowed ' + (l.seats || 'any') + ' to ' + seats); l.seats = seats; } }
    log(l.name, parts.join('. '), d.note);
    say(l.name + ': ' + parts.join('. ') + '.');
    openLicence(l.id);
  }
  // Put a person on a licence, by name. Says why not, when it cannot.
  function putOn(l, email) {
    if (over(l)) return 'That licence has ended. Move its date first.';
    if (l.people.indexOf(email) !== -1) return email + ' is already on it.';
    if (l.kind !== 'firm' && l.people.length >= l.seats) return 'It allows ' + l.seats + (l.seats === 1 ? ' person' : ' people') + ' and is full. Allow more first.';
    if (!person(email)) people.unshift({ email: email, way: '', confirmed: false, joined: null, seen: null, role: 'none', invited: TODAY });
    l.people.push(email);
    log(email, 'Put on ' + l.name + '’s licence', '');
    return '';
  }

  document.addEventListener('click', function (event) {
    var hit = event.target.closest && event.target.closest('[data-do]');
    if (!hit) return;
    var act = hit.dataset.do;
    var id = hit.dataset.id;
    var p = person(state.open);
    var l = licence(state.lic);
    say('');
    if (act === 'as') { state.as = id; }
    else if (act === 'tab') { state.tab = id; state.open = ''; state.lic = ''; }
    else if (act === 'filter') { state.filter = id; }
    else if (act === 'filter-go') { state.filter = id; state.tab = 'people'; }
    else if (act === 'clear') { state.filter = 'all'; state.q = ''; }
    else if (act === 'open') { open(id); }
    else if (act === 'open-from') { state.tab = 'people'; state.filter = 'all'; state.q = ''; open(id); }
    else if (act === 'lic-open') { openLicence(id); }
    else if (act === 'lic-go') { state.tab = 'licences'; openLicence(id); }
    else if (act === 'close') { state.open = ''; state.lic = ''; }
    else if (act === 'box') { state.box = id; }
    else if (act === 'unbox') { state.box = ''; }
    else if (act === 'days') { state.draft.until = stamp(later(Number(id))); }
    else if (act === 'ldays') { state.ldraft.until = stamp(later(Number(id))); }
    else if (act === 'lyear') { var from = unstamp(state.ldraft.until) || TODAY; if (from < TODAY) from = TODAY; state.ldraft.until = stamp(day(from.getFullYear() + 1, from.getMonth() + 1, from.getDate())); }
    else if (act === 'save') { if (state.draft.role === 'owner' && p.role !== 'owner') state.box = 'owner'; else save(); }
    else if (act === 'save-sure') { save(); }
    else if (act === 'lsave') { saveLicence(); }
    else if (act === 'block') { p.blocked = true; log(p.email, 'Blocked', state.draft.note); say(p.email + ' is blocked.'); state.box = ''; }
    else if (act === 'unblock') { p.blocked = false; log(p.email, 'Unblocked', state.draft.note); say(p.email + ' is unblocked.'); }
    else if (act === 'testing') { state.testing = !state.testing; log('Everyone', state.testing ? 'Testing turned on' : 'Testing turned off', ''); say(state.testing ? 'Testing is on.' : 'Testing is off. Roles and licences decide.'); state.box = ''; }
    else if (act === 'unpick') { state.picked = {}; }
    else if (act === 'bulk') {
      var to = document.getElementById('bulk-role').value;
      var list = pickedList();
      list.forEach(function (email) { var one = person(email); var was = ended(one) ? 'Guest, ended' : role(one.role).name; if (one.role !== to) { one.role = to; one.until = null; log(email, was + ' to ' + role(to).name, ''); } });
      say(list.length + (list.length === 1 ? ' person is' : ' people are') + ' now ' + role(to).name + '.');
      state.picked = {};
      if (state.open) open(state.open);
    }
    else if (act === 'add') {
      var lines = document.getElementById('add-emails').value.split(/[\s,;]+/).map(function (t) { return t.trim().toLowerCase(); }).filter(Boolean);
      var bad = lines.filter(function (t) { return !isEmail(t); });
      var told = document.getElementById('add-said');
      if (!lines.length) { told.textContent = 'Write at least one email.'; return; }
      if (bad.length) { told.textContent = 'Not an email: ' + bad.join(', '); return; }
      var as = document.getElementById('add-role').value;
      var until = as === 'guest' ? later(14) : null;
      lines.forEach(function (email) {
        var one = person(email);
        if (one && (one.machine || one.email === ME)) return;
        if (!one) { one = { email: email, way: '', confirmed: false, joined: null, seen: null, role: 'none', invited: TODAY }; people.unshift(one); }
        one.role = as; one.until = until;
        log(email, (one.joined ? 'Now ' : 'Invited as ') + role(as).name + (until ? ' until ' + full(until) : ''), '');
      });
      say(lines.length + (lines.length === 1 ? ' person' : ' people') + ' added as ' + role(as).name + '.');
      state.box = ''; state.filter = 'all'; state.q = '';
    }
    else if (act === 'lic-make') {
      var name = document.getElementById('la-name').value.trim();
      var k = document.getElementById('la-kind').value;
      if (!name) { document.getElementById('la-said').textContent = 'Write the firm’s name.'; return; }
      if (licences.some(function (one) { return one.name.toLowerCase() === name.toLowerCase(); })) { document.getElementById('la-said').textContent = 'That firm has a licence. Change it on its own panel.'; return; }
      var made = { id: 'n' + licences.length, name: name, kind: k, signal: k === 'single' ? document.getElementById('la-signal').value : '', start: TODAY, until: k === 'evaluation' ? later(14) : day(TODAY.getFullYear() + 1, TODAY.getMonth() + 1, TODAY.getDate()), seats: k === 'firm' ? 0 : 5, domain: '', people: [] };
      licences.unshift(made);
      log(name, label(made) + ' started, to ' + full(made.until), '');
      say(name + ': ' + label(made) + ' started. Add its people next.');
      state.box = ''; state.tab = 'licences';
      openLicence(made.id);
    }
    else if (act === 'lic-end') { l.until = later(-1); log(l.name, 'Licence ended', state.ldraft.note); say(l.name + '’s licence is ended.'); state.box = ''; openLicence(l.id); }
    else if (act === 'lic-name') {
      var email = state.ldraft.add.trim().toLowerCase();
      var why = !isEmail(email) ? 'Write one email.' : putOn(l, email);
      if (why) say(why, true); else { say(email + ' is on ' + l.name + '’s licence.'); state.ldraft.add = ''; }
    }
    else if (act === 'lic-drop') { l.people = l.people.filter(function (one) { return one !== id; }); log(id, 'Taken off ' + l.name + '’s licence', ''); say(id + ' is off ' + l.name + '’s licence.'); }
    else if (act === 'lic-off') { var off = licence(id); off.people = off.people.filter(function (one) { return one !== p.email; }); log(p.email, 'Taken off ' + off.name + '’s licence', ''); say(p.email + ' is off ' + off.name + '’s licence.'); }
    else if (act === 'lic-put') { var onto = licence(document.getElementById('put').value); var no = putOn(onto, p.email); if (no) say(no, true); else say(p.email + ' is on ' + onto.name + '’s licence.'); }
    render();
  });
  document.addEventListener('change', function (event) {
    var t = event.target;
    if (t.name === 'role') { state.draft.role = t.value; render(); }
    else if (t.id === 'until') { state.draft.until = t.value; render(); }
    else if (t.name === 'kind') { state.ldraft.kind = t.value; render(); }
    else if (t.id === 'signal') { state.ldraft.signal = t.value; render(); }
    else if (t.id === 'luntil') { state.ldraft.until = t.value; render(); }
    else if (t.id === 'seats' || t.id === 'domain') { render(); }
    else if (t.dataset && t.dataset.pick) { state.picked[t.dataset.pick] = t.checked; render(); }
  });
  document.addEventListener('input', function (event) {
    var t = event.target;
    if (t.id === 'q') { state.q = t.value; render(); }
    else if (t.id === 'note') { state.draft.note = t.value; }
    else if (t.id === 'lnote') { state.ldraft.note = t.value; }
    else if (t.id === 'seats') { state.ldraft.seats = t.value; }
    else if (t.id === 'domain') { state.ldraft.domain = t.value; }
    else if (t.id === 'lperson') { state.ldraft.add = t.value; }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && event.target.id === 'lperson') { event.preventDefault(); var add = document.querySelector('[data-do="lic-name"]'); if (add) add.click(); return; }
    if (event.key !== 'Escape') return;
    if (state.box) { state.box = ''; render(); } else if (state.open || state.lic) { state.open = ''; state.lic = ''; render(); }
  });

  function mount() {
    document.body.prepend(bar);
    if (state.open) open(state.open);
    else if (state.lic) openLicence(state.lic);
    if (asked.get('testing') === 'off') state.testing = false;
    if (asked.get('filter')) state.filter = among(FILTERS, asked.get('filter'), 'all');
    if (asked.get('role') && state.draft) state.draft.role = among(ROLES, asked.get('role'), state.draft.role);
    render();
    addEventListener('resize', drawBar);
    addEventListener('load', drawBar);
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
