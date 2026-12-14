// The "Try it" page (/quantitative-signals/try.html).
//
// A visitor picks symbols and sees what their page could look like. "New test data" draws every figure
// again, by chance, inside the limits in assets/try-data.js. Nothing is read from a provider and nothing
// is sent. The page does not ask who is signed in: it is the same for everyone.
//
// Whatever a visitor types is put on the page as text, never as markup.

import { KINDS, LIMITS, MOVE_LIMITS, makeTry, cleanSymbol } from '/assets/try-data.js';

const STARTERS = ['SPY', 'AAPL', 'TSLA', 'QQQ', 'IWM'];
const MOST = 6; // symbols shown at once
const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'text') node.textContent = value;
    else if (name === 'style') node.style.cssText = value;
    else if (value !== false && value != null) node.setAttribute(name, value);
  }
  node.append(...children.filter(Boolean));
  return node;
}

// The symbols on offer and the ones picked. A link may name some: try.html?symbols=SPY,QQQ
const named = (new URLSearchParams(location.search).get('symbols') || '').split(',').map(cleanSymbol).filter(Boolean);
const offered = [...new Set([...STARTERS, ...named])];
let chosen = named.length ? [...new Set(named)].slice(0, MOST) : STARTERS.slice(0, 2);
let run = 0;

const minus = '−';
const signed = (value, places = 0) => `${value < 0 ? minus : '+'}${Math.abs(value).toFixed(places)}%`;

// ---- The small drawings. Each says in words what it shows, for a reader who cannot see it. ----

function dots(pricing) {
  const row = el('div', { class: 'dots', role: 'img', 'aria-label': pricing.listed ? `Rank ${pricing.rank} of 10` : 'Not among the ten' });
  for (let rank = 1; rank <= 10; rank += 1) row.append(el('i', { class: pricing.listed && rank === pricing.rank ? `on ${pricing.side}` : false }));
  return row;
}

// Bars above and below a middle line: dealer gamma at each price level, or each trade's profit.
function twoWay(values, label, scale) {
  const box = el('div', { class: 'two-way', role: 'img', 'aria-label': label });
  for (const value of values) {
    const tall = Math.max(4, Math.min(100, Math.abs(value) / scale * 100));
    box.append(el('span', {}, [el('i', { class: value < 0 ? 'down' : 'up', style: `height:${tall / 2}%` })]));
  }
  return box;
}

function band(zones) {
  const widest = zones.month;
  const box = el('div', { class: 'band', role: 'img', 'aria-label': `Within ${zones.week}% each side this week, ${zones.month}% this month` });
  box.append(
    el('i', { class: 'month', style: 'left:4%;right:4%' }),
    el('i', { class: 'week', style: `left:${50 - (zones.week / widest) * 46}%;right:${50 - (zones.week / widest) * 46}%` }),
    el('i', { class: 'last' }),
  );
  return box;
}

function days(health) {
  const top = 25;
  const box = el('div', { class: 'days', role: 'img', 'aria-label': `Model error over ${health.days.length} days, against a limit of ${health.limit}%` });
  for (const day of health.days) box.append(el('i', { class: day < health.limit ? 'up' : 'down', style: `height:${(day / top) * 100}%` }));
  box.append(el('b', { style: `bottom:${(health.limit / top) * 100}%` }));
  return box;
}

// ---- One card for each kind of signal. ----

const CARDS = {
  pricing: ({ pricing }) => (pricing.listed
    ? [`${pricing.side === 'buy' ? 'A buy' : 'A sell'}, ranked ${pricing.rank}`, `Model ${pricing.gap}% ${pricing.side === 'buy' ? 'above' : 'below'} the market`, dots(pricing)]
    : ['Not on the top 10', 'No contract among the ten furthest from the market', dots(pricing)]),
  gamma: ({ gamma }) => [
    gamma.positive ? 'Positive' : 'Negative',
    gamma.positive ? `Dealer hedging may slow a move. Gamma turns negative ${gamma.turn}% below the last price.` : `Dealer hedging may amplify a move. Gamma turns positive ${gamma.turn}% above the last price.`,
    twoWay(gamma.levels.map((level) => level.value), 'Dealer gamma at each price level, from 5% below the last price to 5% above', 1),
  ],
  zones: ({ zones }) => [`±${zones.week}% this week`, `A 50% chance of finishing inside this range. ±${zones.month}% for the month`, band(zones)],
  trades: ({ trades }) => [
    `${trades.won} of ${trades.results.length} made money`,
    `Average return of ${signed(trades.average)} relative to each trade’s entry cost`,
    twoWay(trades.results, 'Each past trade’s profit or loss, as a share of its cost', LIMITS.trades.gainHigh),
  ],
  health: ({ health }) => [
    health.inside ? 'Inside its healthy range' : 'Outside its healthy range',
    `Model error ${health.latest}%, healthy below ${health.limit}%`,
    days(health),
  ],
};

function symbolPart(symbol) {
  const made = makeTry(symbol);
  const head = el('div', { class: 'symbol-head' }, [
    el('h3', { text: symbol }),
    el('span', { class: `move ${made.move.up ? 'up' : 'down'}`, text: `${made.move.up ? '+' : minus}${made.move.size.toFixed(1)}%` }),
    el('span', { class: 'test', text: 'Test data' }),
  ]);
  const cards = el('div', { class: 'views' }, KINDS.map((kind) => {
    const [figure, words, drawing] = CARDS[kind.id](made);
    return el('section', { class: 'view fresh' }, [el('h4', { text: kind.name }), el('b', { text: figure }), el('p', { text: words }), drawing]);
  }));
  return el('div', { class: 'symbol' }, [head, cards]);
}

function chips() {
  $('symbols').replaceChildren(el('span', { class: 'label', text: 'Symbols' }), ...offered.map((symbol) => (
    el('button', { type: 'button', class: 'chip', 'data-symbol': symbol, 'aria-pressed': String(chosen.includes(symbol)), text: symbol })
  )));
}

function draw() {
  run += 1;
  $('said').textContent = chosen.length
    ? `Test run ${run}. Every figure below was made up on your screen just now. None is a market figure or a signal.`
    : 'Pick a symbol to see it.';
  $('preview').replaceChildren(...(chosen.length ? chosen.map(symbolPart) : [el('p', { class: 'empty', text: 'No symbol is picked.' })]));
}

function tell(words) { $('add-said').textContent = words; }

function pick(symbol) {
  if (chosen.includes(symbol)) chosen = chosen.filter((one) => one !== symbol);
  else if (chosen.length >= MOST) return tell(`${MOST} symbols at most. Take one off to add another.`);
  else chosen = [...chosen, symbol];
  tell('');
  chips();
  return draw();
}

$('symbols').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-symbol]');
  if (chip) pick(chip.dataset.symbol);
});

$('add').addEventListener('submit', (event) => {
  event.preventDefault();
  const symbol = cleanSymbol($('add-symbol').value);
  if (!symbol) return tell('Type a symbol: up to six letters or digits, a letter first.');
  $('add-symbol').value = '';
  if (!offered.includes(symbol)) offered.push(symbol);
  if (chosen.includes(symbol)) { tell(`${symbol} is already picked.`); return chips(); }
  return pick(symbol);
});

$('roll').addEventListener('click', draw);

$('limits').replaceChildren(
  el('tr', {}, [el('th', { text: 'Each symbol’s move' }), el('td', { text: MOVE_LIMITS })]),
  ...KINDS.map((kind) => el('tr', {}, [el('th', { text: kind.name }), el('td', { text: kind.limits })])),
);

chips();
draw();
