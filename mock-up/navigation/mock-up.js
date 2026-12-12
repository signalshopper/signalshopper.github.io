// The mock-up's own switch. Nothing here would go to the site.
//
// It stands in for the sign-in service: it says who the person is (signed out, signed in, or signed in and on the
// Engine's list), and the header and the pages draw themselves for that person. No sign-in, no request to any
// service, no real account. The choice rides in the address (?as=out, ?as=in, ?as=listed), so it holds from page
// to page when the mock-up is opened straight from its files.

(function () {
  var STATES = [
    { id: 'out', text: 'Signed out' },
    { id: 'in', text: 'Signed in' },
    { id: 'listed', text: 'Signed in, on the Engine’s list' },
  ];
  var PAGES = [
    { id: 'home', text: 'Front page', href: 'index.html' },
    { id: 'live', text: 'Live Signals', href: 'live.html' },
    { id: 'account', text: 'Account', href: 'account.html' },
    { id: 'engine', text: 'Engine', href: 'engine.html' },
  ];
  var EMAIL = 'reader@example.test'; // made up
  var NOTES = {
    'signed-in': 'In the real site “Sign in” opens the sign-in page, then brings the person back to the page they were on.',
    'signed-in-home': 'In the real site “Sign in” opens the sign-in page. From the front page it then lands here, on My Signals.',
    'signed-out': 'Signed out. The person stays on a page anyone may read.',
    'signed-out-home': 'Signed out from a page for signed-in people, so the person lands on the front page.',
  };

  var asked = new URLSearchParams(location.search);
  var state = STATES.some(function (one) { return one.id === asked.get('as'); }) ? asked.get('as') : 'out';
  var note = NOTES[asked.get('note')] || '';
  var page = document.documentElement.dataset.page || '';
  var listeners = [];

  // An address in the mock-up, carrying who the person is. What was asked of one drawing (an open menu, a note) is dropped.
  function address(href, extra) {
    var url = new URL(href, location.href);
    ['menu', 'account', 'note'].forEach(function (name) { url.searchParams.delete(name); });
    url.searchParams.set('as', state);
    Object.keys(extra || {}).forEach(function (name) { url.searchParams.set(name, extra[name]); });
    return url.href;
  }

  function set(next, words) {
    state = next;
    note = words || '';
    document.documentElement.dataset.as = state;
    try { history.replaceState(null, '', address(location.href)); } catch (error) { /* a browser that will not rewrite a file's address */ }
    bar();
    listeners.forEach(function (draw) { draw(); });
  }

  window.MOCK = {
    who: function () { return { email: state === 'out' ? '' : EMAIL, listed: state === 'listed' }; },
    onChange: function (draw) { listeners.push(draw); },
    signIn: function (from) {
      state = 'in';
      if (from === 'home') location.href = address('other.html?page=my', { note: 'signed-in-home' });
      else set('in', NOTES['signed-in']);
    },
    signOut: function (from) {
      state = 'out';
      if (from === 'account' || from === 'engine') location.href = address('index.html', { note: 'signed-out-home' });
      else set('out', NOTES['signed-out']);
    },
  };

  // Every link to another page of the mock-up carries who the person is.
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

  function bar() {
    var choices = STATES.map(function (one) {
      return '<button type="button" data-as-choice="' + one.id + '" aria-pressed="' + (one.id === state) + '">' + one.text + '</button>';
    }).join('');
    var pages = PAGES.map(function (one) {
      return '<a href="' + one.href + '"' + (one.id === page ? ' aria-current="page"' : '') + '>' + one.text + '</a>';
    }).join('');
    box.innerHTML =
      '<div class="mock-row"><b class="mock-tag">Mock-up controls</b><span class="mock-not">Not part of the site.<span class="mock-more"> Every figure below is made up.</span></span></div>' +
      '<div class="mock-row"><span class="mock-label">See as</span><span class="mock-set">' + choices + '</span></div>' +
      '<div class="mock-row"><span class="mock-label">Page</span><span class="mock-set">' + pages + '</span></div>' +
      (note ? '<p class="mock-note">' + note + '</p>' : '');
    fit();
  }

  // The bar sits over the top of the page, and the page starts under it.
  function fit() {
    document.documentElement.style.paddingTop = box.offsetHeight + 'px';
  }

  box.addEventListener('click', function (event) {
    var choice = event.target.closest('[data-as-choice]');
    if (choice) set(choice.dataset.asChoice, '');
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
})();
