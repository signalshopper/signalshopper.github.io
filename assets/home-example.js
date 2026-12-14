// Fictional option quotes for the December example. All dollar amounts are stored in cents.
const companies = ['QQQ', 'SPY', 'NVDA', 'AAPL', 'IWM', 'MSFT', 'TSLA', 'AMD', 'AMZN', 'META'];
const basis = [540, 630, 165, 235, 225, 485, 335, 155, 210, 565];
const expiries = ['Dec 18', 'Dec 24', 'Dec 31', 'Jan 8', 'Jan 15', 'Jan 22'];
const percent = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + '%';
const usd = (v) => '$' + (v / 100).toFixed(2);
function example(i, side) {
  const key = side === 1 ? i : (i + 4) % 10;
  const symbol = companies[key],
    type = (key % 2 === 0) === (side === 1) ? 'Call' : 'Put';
  const row = [2, 3, 1, 4, 3, 5, 2, 1, 3, 4][i],
    col = [2, 4, 1, 3, 1, 0, 5, 2, 4, 3][i];
  const center = basis[key] + (side === 1 ? 0 : 5);
  const market = [650, 410, 360, 525, 700, 845, 690, 390, 580, 475][i] + (side === 1 ? 0 : 25);
  const gap =
    side * (side === 1 ? [38, 35, 32, 30, 28, 27, 25, 24, 22, 20] : [37, 34, 31, 30, 29, 26, 24, 23, 21, 20])[i];
  const strikes = Array.from({ length: 8 }, (_, j) => center + 5 * (3 - j));
  const quote = (r, c) => {
    const x = c - col,
      y = r - row;
    const dist = x * x + y * y;
    const pct =
      dist === 0
        ? gap
        : side *
          Math.max(
            -18,
            Math.min(
              18,
              Math.round(
                24 * Math.exp(-dist / 4) +
                  9 * Math.sin(x * 1.25 - y * 0.58 + i * 0.91) +
                  6 * Math.cos(y * 0.92 + x * 0.59) -
                  6,
              ),
            ),
          );
    const m = Math.round(market * Math.exp((type === 'Call' ? y : -y) * 0.16 + x * 0.09));
    const model = Math.round(m * (1 + pct / 100));
    return { strike: strikes[r], expiry: expiries[c], pct: Math.round((100 * (model - m)) / m), m, model, r, c };
  };
  return { symbol, type, quote, row, col, index: i };
}

export { example, expiries, percent, usd };
