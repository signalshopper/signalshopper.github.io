// Small drawing helpers shared by the charts that plot values over time.

const SVG = 'http://www.w3.org/2000/svg';

export const DAY = 86400000;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Build an SVG element. Text is set as text, never parsed. */
export function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

export const px = (value) => Math.round(value * 10) / 10;

/** "2026-12-01" as a time, at midnight UTC. */
export const day = (date) => Date.parse(`${date}T00:00:00Z`);

/** Round axis values: a step of 1, 2 or 5 times a power of ten that gives at most `most` ticks. */
export function ticks(low, high, most) {
  const rough = (high - low) / Math.max(1, most);
  if (!(rough > 0)) return [low];
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((size) => size >= rough);
  const out = [];
  for (let tick = Math.ceil(low / step) * step; tick <= high + step * 1e-9; tick += step) out.push(Math.round(tick / step) * step + 0); // adding zero turns a negative zero into a plain one
  return out;
}

/**
 * Where a marker's label goes among the labels already placed above a chart, in rows counted down from the top.
 * `spots` are the places it could sit, best first, each `{ from, to }` along the chart; `line` is where its own
 * marker's line runs. A label takes the first row where it does not run into another label, sit across the line
 * of a marker labelled above it, or have its own line cross a label below it. A spot that sits across such a line
 * has no row to go to, so the next spot is tried. With no spot free it takes a new row under the rest: it always answers.
 */
export function labelSpot(placed, spots, line) {
  const clash = (spot, row) => placed.some((other) => (other.row === row && spot.from < other.to + 4 && spot.to > other.from - 4)
    || (other.row < row && other.line > spot.from && other.line < spot.to)
    || (other.row > row && line > other.from && line < other.to));
  // In the row under every label so far, only a line from above can be in the way, and it is in the way of
  // every row below too. So a spot with no row by then has none.
  const under = Math.max(-1, ...placed.map((other) => other.row)) + 1;
  for (const spot of spots) {
    for (let row = 0; row <= under; row += 1) if (!clash(spot, row)) return { spot, row };
  }
  return { spot: spots[0], row: under };
}

/** Every month from one "2026-03" to another, both included. */
export function monthsBetween(first, last) {
  const out = [];
  let [year, month] = first.split('-').map(Number);
  const [endYear, endMonth] = last.split('-').map(Number);
  while ((year < endYear || (year === endYear && month <= endMonth)) && out.length < 600) {
    out.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return out;
}

/** "2026-03" becomes "Mar", or "Mar 2026" when the year is asked for. */
export function monthText(month, withYear = false) {
  const [year, m] = month.split('-').map(Number);
  return withYear ? `${MONTHS[m - 1]} ${year}` : MONTHS[m - 1];
}

/** How wide one letter of a label along the bottom of a chart is taken to be, in px. It is an estimate: nothing is measured. */
const LETTER = 6.2;

/** What two labels along the bottom of a chart keep free between them, in px, at the least. */
const BETWEEN = 8;

/**
 * What a date with its day, such as "Dec 21", keeps free on each side of it from a month's name, in px: a month's own width.
 * Nearer, the two read as one: "Dec Dec 21". But where the months' names stand closer together than that among themselves,
 * a date is one more of a close row, and keeps no more than they do.
 * @param {number[]} months  where the chart marks the first of each month, in px, from left to right
 */
export function dateRoom(months) {
  const name = 3 * LETTER;
  const apart = Math.min(...months.slice(1).map((x, i) => x - months[i])); // Infinity where there are no two
  return apart - name < name ? BETWEEN : name;
}

/**
 * Writes labels along the bottom of a chart and leaves out any that would run into one already written.
 * Call it for the labels that matter most first. `room` is what a label keeps free on each side of it, in px, from
 * the ones that come after it.
 */
export function stamper(group, y) {
  const taken = [];
  return (x, text, anchor = 'middle', room = BETWEEN) => {
    const size = text.length * LETTER;
    const from = anchor === 'middle' ? x - size / 2 : anchor === 'end' ? x - size : x;
    if (taken.some((other) => from < other.to + other.room && from + size > other.from - other.room)) return false;
    taken.push({ from, to: from + size, room });
    group.append(svg('text', { x: px(x), y, 'text-anchor': anchor }, text));
    return true;
  };
}

/** Text safe to put in one cell of a CSV file, including in a spreadsheet that would run a cell starting with "=". */
export function csvCell(value) {
  let text = value === undefined || value === null ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
