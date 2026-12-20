// Labelled figures: a card's one sentence, drawn so a reader can scan it. Each fact of the sentence is a small
// label over its value, and where the sentence sets two numbers against each other there is a small picture:
// a range between its two ends, or a bar filled to a share with a mark where it is compared.
//
// One piece for every card that has no picture of its sentence yet. A card gives its feed's facts as a list
// ("movesFigures" here for the expected move, and one more for each of trades, notes, dealer gamma and the top
// list) and calls "drawFigures". The sentence itself is kept, whole, for a
// screen reader, and is the figures' title for a pointer: the figures are hidden from a screen reader, so nothing
// is read twice. Where there are no figures the sentence stays on show.
//
// A figure may carry an (i): a small button beside its label that shows, on a press, what the figure is, in a line
// of its own under all the figures, so that no figure moves. A second press, or Escape, puts it away. A keyboard
// and a screen reader reach that button and what it shows, and nothing else of the figures.
//
// A figure never tells a reader what to do. Its bar is drawn in the card's plain grey, never in the two colours
// that mean the model is above or below the market.

import {
  movesDays, movesRecord, movesNext, movesVerdict, ONE_SIGMA_SHARE, shortDate, longDate, formatValue, itemEdge,
  tradesSummary, tradesRunning, noteTime, agoText, notesSummary, profileValueAt,
} from './feed.js';
import { amount, share, plural, sumText, levelText, whenText, profileCrossings, entryName } from './readings.js';
import { el } from './styles.js';

/** The styles of the figures. A card that draws them puts this in its own styles. */
export const FIGURES_CSS = `
.figures { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px 20px; margin: 0 0 8px; font-variant-numeric: tabular-nums; }
.figures[hidden] { display: none; }
.figures .fig { min-width: 0; max-width: 100%; }
.figures .k { display: block; color: var(--_muted); font-size: 12px; }
.figures .v { font-size: 15px; font-weight: 600; white-space: nowrap; }
.figures .row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; }
.figures .range { flex: none; position: relative; width: clamp(40px, 12vw, 150px); height: 2px; background: var(--_muted); }
.figures .range::before, .figures .range::after { content: ""; position: absolute; top: -4px; width: 2px; height: 10px; background: var(--_muted); }
.figures .range::before { left: 0; }
.figures .range::after { right: 0; }
.figures .meter { flex: none; position: relative; width: clamp(60px, 22vw, 220px); height: 8px; box-sizing: border-box; border: 1px solid var(--_line); border-radius: 4px; background: var(--_soft); }
.figures .meter i { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 3px; background: var(--_muted); }
.figures .meter b { position: absolute; top: -5px; bottom: -5px; width: 2px; margin-left: -1px; background: var(--_text); }
.figures .n { display: block; color: var(--_muted); font-size: 12px; }
.figures .k.has-i { display: flex; align-items: center; gap: 6px; }
.figures .i { position: relative; flex: none; box-sizing: border-box; width: 16px; height: 16px; margin: 0; padding: 0; border: 1px solid var(--_muted); border-radius: 50%; background: none; color: var(--_muted); font: italic 600 11px/14px Georgia, "Times New Roman", serif; text-align: center; cursor: pointer; }
.figures .i::after { content: ""; position: absolute; inset: -6px; }
.figures .i[aria-expanded="true"] { border-color: var(--_text); color: var(--_text); }
.figures .info-line { order: 1; flex: 0 0 100%; box-sizing: border-box; margin: 0; padding-right: max(0px, calc(100% - 76ch)); color: var(--_text); font-size: 12px; }
.figures .info-line[hidden] { display: none; }
`;

/**
 * What an expected move is, for the (i) beside its label: one sentence, with no number, so that it gives no chance of
 * where a close will fall. The card says the rest on show: one standard deviation in its subtitle, and the 68%
 * benchmark under its chart.
 */
export const EXPECTED_MOVE_IS = 'The move expected in one session, up or down from the last close.';

/**
 * The expected move's sentence as figures, or null where the sentence is short and stays: with no move given for
 * the coming session, or no past day to set one against. Every word and number here is one the sentence says
 * (readMoves in src/readings.js), written the same way, and no number is here that the sentence leaves out: with
 * fewer than 20 past days the sentence gives no share of them, so there is no share here and no bar.
 * The day the move is for is under its value, in the sentence's words ("for Dec 3", "for the coming session").
 *   [{ label, info, infoLabel, value, note }, { label, range: { low, high } }, { label, value, meter: { share, mark }, after, note }]
 * A figure is a label with a value or a range; a bar, what is written after it, and a note under it are each optional,
 * and so is an (i): "info" is what a press on it shows, and "infoLabel" is the button's name for a screen reader.
 */
export function movesFigures(feed) {
  const next = movesNext(feed);
  const record = movesRecord(movesDays(feed));
  if (!next || !record.judged) return null;
  const sigma = `${Math.round(ONE_SIGMA_SHARE * 100)}%`;
  const judged = movesVerdict(record);
  const days = { label: 'Close stayed inside', value: `${record.inside} of ${plural(record.judged, 'past day')}` };
  if (judged) {
    const against = judged.verdict === 'narrow' ? 'less often than' : judged.verdict === 'wide' ? 'more often than' : 'in line with';
    const part = record.inside / record.judged;
    Object.assign(days, {
      meter: { share: part, mark: ONE_SIGMA_SHARE },
      after: share(part, 0),
      note: `${against} the ${sigma} that one standard deviation gives (the mark on the bar)`,
    });
  } else {
    // Too few days to compare: the sentence gives the count and no share, and a bar would draw the comparison.
    days.note = `too few to compare with the ${sigma} that one standard deviation gives`;
  }
  return [
    {
      label: 'Expected move', info: EXPECTED_MOVE_IS, infoLabel: 'What an expected move is',
      value: `±${amount(next.expected)}`, note: next.date ? `for ${shortDate(next.date)}` : 'for the coming session',
    },
    { label: 'Range', range: { low: amount(next.low), high: amount(next.high) } },
    days,
  ];
}

/**
 * The trade record's sentence as figures (readTrades): how many trades and over what days, what they add up to,
 * the share that gained, and where the running total stands against its high. Null with fewer than two trades.
 */
export function tradesFigures(feed) {
  const trades = feed.trades || [];
  if (trades.length < 2) return null;
  const sum = tradesSummary(trades);
  const running = tradesRunning(trades);
  const high = Math.max(...running);
  const low = Math.min(...running);
  const total = running[running.length - 1];
  const figures = [
    { label: 'Trades', value: sum.count.toLocaleString('en-US'), note: `${longDate(trades[0].entered)} to ${longDate(trades[trades.length - 1].exited)}` },
    { label: 'Normalized profit', value: sumText(sum.total) },
    { label: 'Gaining', value: `${Math.round((sum.won / sum.count) * 100)}%`, meter: { share: sum.won / sum.count } },
  ];
  if (high !== low) {
    figures.push(total === high
      ? { label: 'Running total', value: 'at its highest' }
      : { label: 'Running total', value: `${(high - total).toFixed(2)} below its high of ${sumText(high)}`, note: total === low ? 'the lowest it has been' : undefined });
  }
  return figures;
}

/**
 * The notes' sentence as figures (readNotes): how long ago the newest was written, and how many are from the
 * last 30 days. Null with fewer than two notes. It says nothing of which way a note leans.
 */
export function notesFigures(feed, now = Date.now()) {
  const notes = feed.notes || [];
  if (notes.length < 2) return null;
  const sum = notesSummary(notes, now);
  const recent = sum.recent === 0 ? `none of the ${sum.count} notes` : sum.recent === sum.count ? `all ${sum.count} notes` : `${sum.recent} of the ${sum.count} notes`;
  return [
    { label: 'Newest note', value: agoText(noteTime(notes[0]), now) || whenText(notes[0].at) },
    { label: 'From the last 30 days', value: recent, meter: { share: sum.recent / sum.count } },
  ];
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A profile's sentence as figures (readProfile): the value at the last price, and where it changes sign.
 * Null where the sentence stays: with no last price inside the levels, or a value of zero there.
 */
export function profileFigures(feed) {
  const points = feed.points;
  const last = (feed.markers || []).find((marker) => marker.kind === 'last') || null;
  const now = last ? profileValueAt(points, last.level) : null;
  if (now === null || now === 0) return null;
  const at = { label: capital(feed.valueName || 'value'), value: formatValue(now, feed.valueFormat, feed.valueUnit), note: `at the last price of ${levelText(last.level)}` };
  const cross = profileCrossings(points, last.level)[0];
  if (!cross) {
    return [at, { label: `Stays ${now > 0 ? 'above' : 'below'} zero`, range: { low: levelText(points[0].level), high: levelText(points[points.length - 1].level) }, note: 'at every level shown' }];
  }
  const side = `${cross.at > last.level ? 'above' : 'below'} the last price`;
  if (cross.from === cross.to) return [at, { label: 'Is zero at', value: levelText(cross.at), note: side }];
  return [at, { label: 'Changes sign', range: { low: levelText(cross.from), high: levelText(cross.to) }, note: side }];
}

/**
 * The top list's sentence as figures (readRanked): what the provider puts first on each list, and with what.
 * Given the feeds that loaded. Null where the sentence stays: no list, an empty list, or one of two empty.
 */
export function rankedFigures(feeds) {
  const lists = (feeds || []).filter(Boolean);
  if (!lists.length || lists.length > 2 || lists.some((feed) => !feed.items.length)) return null;
  const top = (feed, label, named = true) => {
    const item = feed.items[0];
    const value = itemEdge(item);
    const number = value === null ? null : formatValue(value, feed.valueFormat, feed.valueUnit);
    return { label, value: entryName(item), note: number === null ? 'with no value' : `with ${named ? `${feed.valueName || 'gap'} ` : ''}${number}` };
  };
  if (lists.length === 1) return [top(lists[0], `First of ${lists[0].items.length.toLocaleString('en-US')} on this list`)];
  return [top(lists[0], 'First on one list'), top(lists[1], 'First on the other', (lists[1].valueName || 'gap') !== (lists[0].valueName || 'gap'))];
}

const within = (value) => `${Math.max(0, Math.min(1, value)) * 100}%`;

/**
 * Draw a list of figures in "box" in place of the sentence in "says", or, given none, leave the sentence on show
 * and empty the box. The one call a card makes, each time it has a feed in. Everything is put in as text.
 */
export function drawFigures(box, figures, says) {
  const some = Array.isArray(figures) && figures.length > 0;
  // What was open, and whether the keyboard was on an (i), before the figures are drawn anew.
  const before = [...box.querySelectorAll('button.i')];
  const open = new Set(before.filter((button) => button.getAttribute('aria-expanded') === 'true').map((button) => button.getAttribute('aria-label')));
  const active = box.getRootNode?.().activeElement ?? null;
  const held = before.includes(active) ? active.getAttribute('aria-label') : null;
  says.className = some ? 'says sr' : 'says';
  box.hidden = !some;
  // With no (i) the figures are hidden from a screen reader whole. With one, each part that repeats the sentence is
  // hidden on its own, so that the (i) and what it shows can be reached.
  const told = some && figures.some((one) => one.info);
  if (told) box.removeAttribute('aria-hidden');
  else box.setAttribute('aria-hidden', 'true');
  if (!some) {
    box.replaceChildren();
    box.removeAttribute('title');
    return;
  }
  // A pointer over the figures reads the whole sentence. With an (i), the title is on each part that is hidden from a
  // screen reader and not on the box, so that a screen reader is not given the sentence a second time.
  const unread = told ? { 'aria-hidden': 'true', title: says.textContent } : {};
  if (told) box.removeAttribute('title');
  else box.setAttribute('title', says.textContent);
  let refocus = null;
  box.replaceChildren(...figures.flatMap((one, index) => {
    const row = el('span', { class: 'row', ...(one.info ? unread : {}) });
    if (one.range) {
      row.append(el('span', { class: 'v', text: one.range.low }), el('span', { class: 'range' }), el('span', { class: 'v', text: one.range.high }));
    } else {
      row.append(el('span', { class: 'v', text: one.value }));
    }
    if (one.meter) {
      const fill = el('i');
      fill.style.width = within(one.meter.share);
      // A bar with nothing to compare its share with has no mark.
      const mark = typeof one.meter.mark === 'number' ? el('b') : null;
      if (mark) mark.style.left = within(one.meter.mark);
      row.append(el('span', { class: 'meter' }, fill, mark));
    }
    if (one.after) row.append(el('span', { class: 'v', text: one.after }));
    if (!one.info) {
      return [el('div', { class: 'fig', ...unread }, el('span', { class: 'k', text: one.label }), row, one.note ? el('span', { class: 'n', text: one.note }) : null)];
    }
    const name = one.infoLabel || one.label;
    const shown = open.has(name);
    // What the (i) shows comes next in the page for a screen reader, and is drawn under all the figures.
    const id = `figures-what-${index}`;
    const what = el('p', { class: 'info-line', id, text: one.info });
    what.hidden = !shown;
    const button = el('button', { type: 'button', class: 'i', 'aria-label': name, 'aria-expanded': String(shown), 'aria-controls': id }, el('span', { 'aria-hidden': 'true', text: 'i' }));
    const show = (on) => {
      what.hidden = !on;
      button.setAttribute('aria-expanded', String(on));
    };
    button.addEventListener('click', () => show(what.hidden));
    button.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !what.hidden) show(false); });
    if (held === name) refocus = button;
    return [
      el('div', { class: 'fig' },
        el('span', { class: 'k has-i' }, el('span', { class: 't', ...unread, text: one.label }), button),
        row, one.note ? el('span', { class: 'n', ...unread, text: one.note }) : null),
      what,
    ];
  }));
  // A new reading of the feed leaves the keyboard where it was.
  if (refocus) refocus.focus({ preventScroll: true });
}
