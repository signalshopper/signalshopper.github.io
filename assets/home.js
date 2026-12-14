// The public example is deterministic and independent of accounts, provider feeds and licensed runs.
import { example, expiries, percent, usd } from './home-example.js';

const el = (id) => document.getElementById(id);
let side = 1,
  rank = 0,
  expanded = false;
const label = (pick, cell) => pick.symbol + ' ' + cell.strike + ' ' + pick.type + ', ' + cell.expiry;

function rows() {
  el('above').setAttribute('aria-pressed', side === 1);
  el('below').setAttribute('aria-pressed', side === -1);
  el('definition').textContent = side === 1 ? 'Largest gaps · Model above market' : 'Largest gaps · Model below market';
  el('orders').replaceChildren();
  for (let i = 0; i < 10; i++) {
    const pick = example(i, side),
      cell = pick.quote(pick.row, pick.col);
    const btn = document.createElement('button');
    btn.className = 'line';
    btn.setAttribute('aria-pressed', i === rank);
    btn.setAttribute(
      'aria-label',
      i +
        1 +
        '. ' +
        label(pick, cell) +
        '. Market ' +
        usd(cell.m) +
        ', model ' +
        usd(cell.model) +
        ', gap ' +
        percent(cell.pct),
    );
    const cols = [
      i + 1,
      pick.symbol,
      cell.strike + ' ' + pick.type + ' · ' + cell.expiry,
      usd(cell.m),
      usd(cell.model),
      percent(cell.pct),
    ];
    for (const text of cols) {
      const span = document.createElement('span');
      span.textContent = text;
      btn.append(span);
    }
    btn.lastChild.className = side === 1 ? 'pos' : 'neg';
    btn.onclick = () => {
      rank = i;
      for (const [n, node] of [...el('orders').children].entries()) node.setAttribute('aria-pressed', n === rank);
      drawMap();
      if (matchMedia('(max-width:950px)').matches && el('active').getBoundingClientRect().top > innerHeight - 150)
        el('active').closest('.map').scrollIntoView({ block: 'nearest' });
    };
    el('orders').append(btn);
  }
  drawMap();
}
function drawMap() {
  const pick = example(rank, side),
    board = el('matrix');
  el('active').textContent = pick.symbol + ' · ' + pick.type + 's';
  el('guide').textContent = 'Strike × expiry · White outline marks #' + (rank + 1);
  board.replaceChildren();
  const axis = (text) => {
    const span = document.createElement('span');
    span.textContent = text;
    board.append(span);
    return span;
  };
  axis('Strike');
  const columns = expiries.map(axis),
    strikes = [];
  function inspect(cell, target) {
    for (const node of board.querySelectorAll('button')) node.setAttribute('aria-pressed', node === target);
    strikes.forEach((axis, r) => axis.classList.toggle('axis', r === cell.r));
    columns.forEach((axis, c) => axis.classList.toggle('axis', c === cell.c));
    el('spot').replaceChildren();
    for (const [name, text] of [
      [pick.symbol + ' ' + pick.type, cell.strike + ' · ' + cell.expiry],
      ['Market', usd(cell.m)],
      ['Model', usd(cell.model)],
      ['Gap', percent(cell.pct)],
    ]) {
      const group = document.createElement('div'),
        key = document.createElement('span'),
        val = document.createElement('b');
      key.textContent = name;
      val.textContent = text;
      if (name === 'Gap' && cell.pct) val.className = cell.pct > 0 ? 'pos' : 'neg';
      group.append(key, val);
      el('spot').append(group);
    }
  }
  let selected;
  for (let r = 0; r < 8; r++) {
    const strike = axis(pick.quote(r, 0).strike);
    strike.className = 'strike';
    strikes.push(strike);
    for (let c = 0; c < 6; c++) {
      const cell = pick.quote(r, c),
        btn = document.createElement('button');
      const intensity = Math.min(1, Math.abs(cell.pct) / 22);
      const end = cell.pct > 0 ? [10, 113, 86] : [162, 52, 73];
      btn.style.backgroundColor =
        'rgb(' + [39, 51, 71].map((v, n) => Math.round(v + intensity * (end[n] - v))).join(',') + ')';
      btn.textContent = percent(cell.pct);
      const desc =
        label(pick, cell) +
        ' · ' +
        percent(cell.pct) +
        ' · Market ' +
        usd(cell.m) +
        ' · Model ' +
        usd(cell.model);
      btn.setAttribute('aria-label', desc);
      btn.title = desc;
      btn.onclick = () => inspect(cell, btn);
      btn.tabIndex = -1;
      btn.onkeydown = (e) => {
        const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
        if (!move) return;
        e.preventDefault();
        const rr = r + move[0],
          cc = c + move[1];
        if (rr < 0 || rr > 7 || cc < 0 || cc > 5) return;
        const next = board.querySelectorAll('button')[rr * 6 + cc];
        next.focus();
        next.click();
      };
      btn.onfocus = () => {
        for (const other of board.querySelectorAll('button')) other.tabIndex = other === btn ? 0 : -1;
      };
      if (r === pick.row && c === pick.col) {
        btn.className = 'ranked';
        btn.tabIndex = 0;
        selected = btn;
      }
      board.append(btn);
    }
  }
  inspect(pick.quote(pick.row, pick.col), selected);
}
function toggleRows() {
  expanded = !expanded;
  el('orders').classList.toggle('expanded', expanded);
  el('more').textContent = expanded ? 'Show fewer ↑' : 'Show all 10 ↓';
  el('more').setAttribute('aria-expanded', expanded);
}
el('more').onclick = toggleRows;
el('above').onclick = () => {
  side = 1;
  rank = 0;
  rows();
};
el('below').onclick = () => {
  side = -1;
  rank = 0;
  rows();
};
el('about').onclick = () => {
  const item = el('explain');
  item.hidden = !item.hidden;
  el('about').setAttribute('aria-expanded', !item.hidden);
  el('about').textContent = item.hidden ? 'How to read the heat map ↓' : 'Close explanation ↑';
  if (!item.hidden) item.scrollIntoView({ block: 'nearest' });
};
const tiles = ['221111000', '321222100', '434322211', '555433222', '565554333', '455655443'];
el('tilemap').innerHTML = tiles
  .map((row, y) =>
    [...row]
      .map(
        (code, x) =>
          '<rect rx="2" x="' +
          (4 + 26 * x) +
          '" y="' +
          (2 + 15 * y) +
          '" width="24" height="13" fill="' +
          ['#a83954', '#81354c', '#503144', '#273850', '#205350', '#187865', '#1da380'][code] +
          '"/>',
      )
      .join(''),
  )
  .join('');
el('volbars').innerHTML =
  '<rect x="2" y="21" width="236" height="50" fill="#504884" opacity=".46"/><path d="M2 21H238M2 71H238" stroke="#9489d3" stroke-dasharray="4 3"/><path d="M2 46H238" stroke="#a4aecb"/>' +
  [
    9, -16, 18, -8, 23, 34, -12, 14, -29, -15, 10, 22, -9, 15, 39, 20, -17, -13, 23, -36, 11, 16, -11, 14, 25,
    -17, 11, -21, -8,
  ]
    .map(
      (v, i) =>
        '<rect x="' +
        (5 + i * 8) +
        '" y="' +
        (46 - Math.max(v, 0)) +
        '" width="5" height="' +
        Math.abs(v) +
        '" rx="1" fill="' +
        (v > 0 ? '#c2b3ff' : '#9183de') +
        '"/>',
    )
    .join('');

rows();
document.querySelector('.boards').hidden = false;
document.querySelector('.under').hidden = false;
