// The site's header, proposed: the mock-up's copy of what would be /assets/site-header.js.
//
// A page writes one element and loads this script and site-header.css:
//
//   <header class="site-header" data-site-header data-current="live" data-slim>
//     <a class="sh-brand" href="/">SignalShopper</a>      (so there is a way home before any script runs)
//   </header>
//
// The script draws the rest: the links, the Engine link for a person on its list, and the account.
// The links are written here once. No page holds a copy of them.
//
// What differs in the mock-up, and only here:
//   - who the person is comes from the mock-up's switch (window.MOCK), not from the sign-in service.
//     The real script would ask desk.who() and desk.panelRole(), as assets/account.js does today.
//   - the links lead to the mock-up's own files. The real addresses are beside each one.
//   - "Sign in" and "Sign out" flip the switch. The real ones go to /sign-in.html and to desk.signOut().
//   - it is a plain script, so the mock-up opens straight from its file. The real one would be a module.

(function () {
  // The links, in order. `for` says who is shown a link: everyone, a signed-in person, or a person on the Engine's list.
  var LINKS = [
    { id: 'my', text: 'My Signals', href: 'other.html?page=my', real: '/quantitative-signals/index.html', for: 'in' },
    { id: 'live', text: 'Live Signals', href: 'live.html', real: '/quantitative-signals/live.html' },
    { id: 'symbols', text: 'Symbols', href: 'other.html?page=symbols', real: '/quantitative-signals/symbol.html' },
    { id: 'store', text: 'Signal Store', href: 'other.html?page=store', real: '/quantitative-signals/store.html' },
    { id: 'host', text: 'Host signals', href: 'other.html?page=host', real: '/host/' },
    { id: 'engine', text: 'Engine', href: 'engine.html', real: '/quantitative-signals/panel.html', for: 'listed' },
  ];
  var HOME = 'index.html'; // real: /
  var ACCOUNT = 'account.html'; // real: /account.html
  var TRIAL = 'index.html#pricing'; // real: /#pricing
  var LOGO = '../../assets/logo-mark.svg'; // real: /assets/logo-mark.svg

  // Another mock-up may draw this header with links of its own (mock-up/shape/ does, to try other names).
  // It sets window.MOCK_HEADER before this script runs. The real script has no such door.
  var OTHER = window.MOCK_HEADER || {};
  if (OTHER.home) HOME = OTHER.home;
  if (OTHER.account) ACCOUNT = OTHER.account;
  if (OTHER.trial) TRIAL = OTHER.trial;
  if (OTHER.logo) LOGO = OTHER.logo;
  function allLinks() { return typeof OTHER.links === 'function' ? OTHER.links() : LINKS; }

  var header = document.querySelector('[data-site-header]');
  if (!header) return;
  var current = header.dataset.current || '';
  var slot = header.querySelector('[data-slot]'); // a line the page wrote for the header, kept through every drawing

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (name) {
      if (name === 'text') node.textContent = attrs[name];
      else if (attrs[name] !== false && attrs[name] != null) node.setAttribute(name, attrs[name]);
    });
    (children || []).forEach(function (child) { if (child) node.append(child); });
    return node;
  }

  function shown(link, who) {
    if (link.for === 'listed') return who.listed;
    if (link.for === 'admin') return Boolean(who.admin); // mock-up/admin/ adds a link for owners only
    if (link.for === 'in') return Boolean(who.email);
    return true;
  }

  function draw() {
    var who = window.MOCK.who(); // { email: '' | 'reader@example.test', listed: true | false }
    var wasOpen = header.hasAttribute('data-open');

    var brand = el('a', { class: 'sh-brand', href: HOME, 'aria-label': 'SignalShopper home' }, [
      el('img', { src: LOGO, alt: '', width: 32, height: 32 }),
      el('span', {}, ['Signal', el('span', { class: 'sh-blue', text: 'Shopper' })]),
    ]);

    var links = el('nav', { class: 'sh-links', 'aria-label': 'Site' }, allLinks().filter(function (link) { return shown(link, who); }).map(function (link) {
      return el('a', { href: link.href, class: link.cls || (link.id === 'engine' ? 'sh-engine' : false), 'aria-current': link.id === current ? 'page' : false, text: link.text });
    }));

    var account = el('div', { class: 'sh-account' });
    var quick = null;
    if (!who.email) {
      var signIn = el('a', { class: 'sh-signin', href: '#', text: 'Sign in' });
      signIn.addEventListener('click', enter);
      account.append(signIn, el('a', { class: 'sh-trial', href: TRIAL, text: 'Start free trial' }));
      quick = el('a', { class: 'sh-signin', href: '#', text: 'Sign in' });
      quick.addEventListener('click', enter);
    } else {
      var button = el('button', { type: 'button', class: 'sh-who', 'aria-expanded': 'false', 'aria-controls': 'sh-menu', title: 'Signed in as ' + who.email }, [
        el('span', { class: 'sh-letter', 'aria-hidden': 'true', text: who.email[0].toUpperCase() }),
        el('span', { class: 'sh-email', text: who.email }),
        el('span', { class: 'sh-caret', 'aria-hidden': 'true' }),
      ]);
      var out = el('button', { type: 'button', text: 'Sign out' });
      out.addEventListener('click', leave);
      var menu = el('div', { class: 'sh-menu', id: 'sh-menu', hidden: '' }, [
        el('p', { class: 'sh-as' }, ['Signed in as', el('b', { text: who.email })]),
        el('a', { href: ACCOUNT, 'aria-current': current === 'account' ? 'page' : false, text: 'Account' }),
        out,
      ]);
      button.addEventListener('click', function () {
        var open = menu.hidden;
        menu.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
      });
      account.append(button, menu);
      // Narrow: the bar still says the person is signed in, by the account's letter, which leads to the account.
      quick = el('a', { class: 'sh-me', href: ACCOUNT, title: 'Signed in as ' + who.email, 'aria-label': 'Account, signed in as ' + who.email }, [
        el('span', { class: 'sh-letter', 'aria-hidden': 'true', text: who.email[0].toUpperCase() }),
      ]);
    }

    var toggle = el('button', { type: 'button', class: 'sh-toggle', 'aria-expanded': String(wasOpen), 'aria-controls': 'sh-panel' }, [
      el('span', { class: 'sh-bars', 'aria-hidden': 'true' }), 'Menu',
    ]);
    toggle.addEventListener('click', function () {
      var open = !header.hasAttribute('data-open');
      header.toggleAttribute('data-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    });

    var slotBox = el('div', { class: 'sh-slot' }, slot ? [slot] : []);
    header.replaceChildren(el('div', { class: 'sh-in' }, [
      brand,
      el('div', { class: 'sh-panel', id: 'sh-panel' }, [links, account]),
      slotBox,
      el('div', { class: 'sh-end' }, [quick, toggle]),
    ]));

    // For the screenshots: ?menu=open draws the narrow menu open, ?account=open the account's menu.
    var asked = new URLSearchParams(location.search);
    if (asked.get('menu') === 'open') { header.setAttribute('data-open', ''); toggle.setAttribute('aria-expanded', 'true'); }
    if (asked.get('account') === 'open' && who.email) account.querySelector('.sh-who').click();
  }

  // The real "Sign in" is a link to /sign-in.html?next=<this page>. The sign-in page brings the person back here,
  // except from the front page, where it takes them on to My Signals.
  function enter(event) {
    event.preventDefault();
    window.MOCK.signIn(current);
  }

  // The real "Sign out" forgets the session. The person stays on a page anyone may read,
  // and is taken to the front page from a page that is for signed-in people (the account, the Engine).
  function leave() {
    window.MOCK.signOut(current);
  }

  // A press anywhere else, or Escape, closes the account's menu.
  document.addEventListener('click', function (event) {
    var menu = header.querySelector('.sh-menu');
    var button = header.querySelector('.sh-who');
    if (!menu || menu.hidden || !button || event.target.closest('.sh-account')) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var menu = header.querySelector('.sh-menu');
    var button = header.querySelector('.sh-who');
    if (menu && !menu.hidden && button) { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); button.focus(); }
    if (header.hasAttribute('data-open')) { header.removeAttribute('data-open'); header.querySelector('.sh-toggle').setAttribute('aria-expanded', 'false'); }
  });

  window.MOCK.onChange(draw);
  draw();
})();
