// The mock-up's own switch and made-up figures, for the proposed shape of the whole app.
// Nothing here would go to the site.
//
// It stands in for the sign-in service (signed out, signed in, signed in and on the Engine's list) and lets the
// first link be tried under two names. Both choices ride in the address (?as=, ?name=), so they hold from page
// to page when the mock-up is opened straight from its files. No sign-in, no request to any service, no real
// account, and no market figure: every symbol, provider and number below is made up.

(function () {
  var STATES = [
    { id: 'out', text: 'Signed out' },
    { id: 'in', text: 'Signed in' },
    { id: 'listed', text: 'Signed in, on the Engine’s list' },
  ];
  var NAMES = [
    { id: 'my', text: 'My Signals' },
    { id: 'watch', text: 'Watchlist' },
  ];
  var PAGES = [
    { id: 'my', href: 'my.html' },
    { id: 'symbols', text: 'Symbols', href: 'symbols.html' },
    { id: 'providers', text: 'Providers', href: 'providers.html' },
    { id: 'store', text: 'Store', href: 'store.html' },
    { id: 'try', text: 'Try it', href: 'try.html' },
  ];
  var EMAIL = 'reader@example.test'; // made up
  var NOTES = {
    'signed-in': 'In the real site “Sign in” opens the sign-in page, then brings the person back to the page they were on.',
    'signed-out': 'Signed out. The person stays on a page anyone may read.',
  };

  var asked = new URLSearchParams(location.search);
  function among(list, id, otherwise) { return list.some(function (one) { return one.id === id; }) ? id : otherwise; }
  var state = among(STATES, asked.get('as'), 'out');
  var name = among(NAMES, asked.get('name'), 'my');
  var note = '';
  var page = document.documentElement.dataset.page || '';
  var listeners = [];

  function firstName() { return NAMES.filter(function (one) { return one.id === name; })[0].text; }

  // An address in the mock-up, carrying who the person is and what the first link is called.
  function address(href, extra) {
    var url = new URL(href, location.href);
    ['menu', 'account'].forEach(function (key) { url.searchParams.delete(key); });
    url.searchParams.set('as', state);
    url.searchParams.set('name', name);
    Object.keys(extra || {}).forEach(function (key) { url.searchParams.set(key, extra[key]); });
    return url.href;
  }

  function redraw(words) {
    note = words || '';
    document.documentElement.dataset.as = state;
    try { history.replaceState(null, '', address(location.href)); } catch (error) { /* a browser that will not rewrite a file's address */ }
    bar();
    listeners.forEach(function (draw) { draw(); });
  }

  window.MOCK = {
    who: function () { return { email: state === 'out' ? '' : EMAIL, listed: state === 'listed' }; },
    firstName: firstName,
    onChange: function (draw) { listeners.push(draw); },
    signIn: function () { state = 'in'; redraw(NOTES['signed-in']); },
    signOut: function () { state = 'out'; redraw(NOTES['signed-out']); },
  };

  // The header of mock-up/navigation/, drawn with this proposal's links.
  window.MOCK_HEADER = {
    home: 'other.html?page=front', // real: /
    account: 'other.html?page=account', // real: /account.html
    trial: 'store.html#licences', // real: /#pricing today
    logo: '../../assets/logo-mark.svg',
    links: function () {
      return [
        { id: 'my', text: firstName(), href: 'my.html', for: 'in' }, // real: /quantitative-signals/index.html
        { id: 'symbols', text: 'Symbols', href: 'symbols.html' }, // real: /quantitative-signals/symbol.html
        { id: 'providers', text: 'Providers', href: 'providers.html' }, // real: /quantitative-signals/live.html
        { id: 'store', text: 'Store', href: 'store.html' }, // real: /quantitative-signals/store.html
        { id: 'host', text: 'For providers', href: 'other.html?page=host', cls: 'sh-apart' }, // real: /host/
        { id: 'engine', text: 'Engine', href: 'other.html?page=engine', for: 'listed' }, // real: /quantitative-signals/panel.html
      ];
    },
  };

  // Every link to another page of the mock-up carries the two choices.
  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('a[href]');
    if (!link) return;
    var raw = link.getAttribute('href');
    if (!raw || raw[0] === '#' || /^(https?:|mailto:)/.test(raw) || raw.indexOf('.html') === -1) return;
    link.href = address(link.href);
  }, true);

  var box = document.createElement('div');
  box.className = 'mock-bar';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'Mock-up controls');

  function pressed(list, chosen, key) {
    return list.map(function (one) {
      return '<button type="button" data-' + key + '="' + one.id + '" aria-pressed="' + (one.id === chosen) + '">' + one.text + '</button>';
    }).join('');
  }

  function bar() {
    var pages = PAGES.map(function (one) {
      return '<a href="' + one.href + '"' + (one.id === page ? ' aria-current="page"' : '') + '>' + (one.text || firstName()) + '</a>';
    }).join('');
    box.innerHTML =
      '<div class="mock-row"><b class="mock-tag">Mock-up controls</b><span class="mock-not">Not part of the site.<span class="mock-more"> Every symbol, provider and figure below is made up.</span></span></div>' +
      '<div class="mock-row"><span class="mock-label">See as</span><span class="mock-set">' + pressed(STATES, state, 'as-choice') + '</span></div>' +
      '<div class="mock-row"><span class="mock-label">First link</span><span class="mock-set">' + pressed(NAMES, name, 'name-choice') + '</span></div>' +
      '<div class="mock-row"><span class="mock-label">Page</span><span class="mock-set">' + pages + '</span></div>' +
      (note ? '<p class="mock-note">' + note + '</p>' : '');
    fit();
  }

  // The bar sits over the top of the page, and the page starts under it.
  function fit() { document.documentElement.style.paddingTop = box.offsetHeight + 'px'; }

  box.addEventListener('click', function (event) {
    var who = event.target.closest('[data-as-choice]');
    var called = event.target.closest('[data-name-choice]');
    if (who) { state = who.dataset.asChoice; redraw(''); }
    if (called) { name = called.dataset.nameChoice; redraw(''); }
  });

  document.documentElement.dataset.as = state;
  function mount() {
    document.body.prepend(box);
    bar();
    addEventListener('resize', fit);
    addEventListener('load', fit);
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);

  // ---- Made-up things to show. The same every time: no clock and no chance in them. ----

  var SYMBOLS = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF'];
  var VIEWS = {
    top10: 'Top 10',
    heat: 'Heat map',
    gamma: 'Dealer Gamma',
    zones: 'Probability Zones',
    trades: 'Record of trades',
    health: 'Model health',
    move: 'One Day Expected Move',
    flow: 'Order flow',
  };
  var PROVIDERS = [
    { id: 'house', name: 'Made-up house engine', words: 'Prices every listed contract each weekday evening.', reads: 'Signed-in readers', views: ['top10', 'heat', 'gamma', 'zones', 'trades', 'health'], symbols: SYMBOLS, across: ['top10'] },
    { id: 'one', name: 'Made-up provider one', words: 'A range for tomorrow, for a few symbols.', reads: 'Everyone, sample', views: ['move'], symbols: ['AAA', 'BBB', 'CCC'], across: [] },
    { id: 'two', name: 'Made-up provider two', words: 'Where the day’s orders went, by strike.', reads: 'Everyone, sample', views: ['flow'], symbols: ['AAA', 'DDD'], across: [] },
  ];

  function seeded(text) {
    var seed = 7;
    for (var i = 0; i < text.length; i += 1) seed = (seed * 31 + text.charCodeAt(i)) % 9973;
    return function () { seed = (seed * 73 + 41) % 9973; return seed / 9973; };
  }

  function esc(text) { return String(text).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // A made-up move for a symbol, the same wherever it is shown.
  function move(symbol) {
    var next = seeded('move' + symbol);
    var size = (next() * 3).toFixed(1);
    var up = next() > 0.45;
    return '<span class="move ' + (up ? 'up' : 'down') + '">' + (up ? '+' : '−') + size + '%</span>';
  }

  // A stand-in for a chart: a row of bars. The real page draws the provider's own view here.
  function bars(key, count) {
    var next = seeded(key);
    var out = '<div class="bars" role="img" aria-label="A stand-in chart, made-up figures">';
    for (var i = 0; i < (count || 28); i += 1) {
      var tall = 12 + Math.round(next() * 80);
      out += '<i class="' + (next() > 0.5 ? 'up' : 'down') + '" style="height:' + tall + '%"></i>';
    }
    return out + '</div>';
  }

  function ranked(symbols, sign, rows) {
    var out = '<table class="ranked"><tr><th></th><th>Symbol</th><th>Contract</th><th>Market</th><th>Model</th><th>Gap</th></tr>';
    for (var i = 0; i < rows; i += 1) {
      var symbol = symbols[(i * 3 + (sign > 0 ? 0 : 2)) % symbols.length];
      var gap = 45 - i * 4;
      var market = 1 + i;
      out += '<tr><td>' + (i + 1) + '</td><td><a href="symbols.html?symbol=' + symbol + '">' + symbol + '</a></td><td>' + (100 + i * 10) + (i % 2 ? ' put' : ' call') + ' · week ' + (1 + i % 4) +
        '</td><td>$' + market.toFixed(2) + '</td><td>$' + (market * (1 + sign * gap / 100)).toFixed(2) + '</td><td><span class="gap ' + (sign > 0 ? 'up' : 'down') + '">' + (sign > 0 ? '+' : '−') + gap + '%</span></td></tr>';
    }
    return out + '</table>';
  }

  // One view of one provider, as a card. `symbol` is empty for a view across every symbol.
  function view(provider, id, symbol, options) {
    var opts = options || {};
    var body = id === 'top10'
      ? '<div class="sides"><div><div class="side-name buy">Buys<span>model above market</span></div>' + ranked(provider.symbols, 1, 5) + '</div><div><div class="side-name sell">Sells<span>model below market</span></div>' + ranked(provider.symbols, -1, 5) + '</div></div>'
      : bars(provider.id + id + symbol, id === 'heat' || id === 'flow' ? 44 : 28);
    var by = opts.nameProvider ? '<a href="providers.html?provider=' + provider.id + '">' + esc(provider.name) + '</a> · ' : '';
    var of = symbol && opts.nameSymbol ? '<a href="symbols.html?symbol=' + symbol + '">' + symbol + '</a> · ' : '';
    return '<section class="view' + (id === 'top10' || id === 'heat' || id === 'flow' ? ' wide' : '') + '">' +
      '<div class="view-head"><h3>' + VIEWS[id] + '</h3><p>' + by + of + 'made-up figures</p><span class="grow"></span>' +
      '<button type="button" class="deliver" title="Have this sent to you at a time you choose. It then shows under your deliveries.">Deliver</button></div>' + body + '</section>';
  }

  window.MADE = {
    symbols: SYMBOLS,
    views: VIEWS,
    providers: PROVIDERS,
    provider: function (id) { return PROVIDERS.filter(function (one) { return one.id === id; })[0] || PROVIDERS[0]; },
    covering: function (symbol) { return PROVIDERS.filter(function (one) { return one.symbols.indexOf(symbol) !== -1; }); },
    move: move,
    bars: bars,
    view: view,
    esc: esc,
  };
})();
