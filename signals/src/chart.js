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

/**
 * Writes labels along the bottom of a chart and leaves out any that would run into one already written.
 * Call it for the labels that matter most first.
 */
export function stamper(group, y) {
  const taken = [];
  return (x, text, anchor = 'middle') => {
    const size = text.length * 6.2;
    const from = anchor === 'middle' ? x - size / 2 : anchor === 'end' ? x - size : x;
    if (taken.some((other) => from < other.to + 8 && from + size > other.from - 8)) return false;
    taken.push({ from, to: from + size });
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
