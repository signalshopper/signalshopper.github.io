// Makes the site's icon files and its share picture from the logo's own shapes.
//   node .github/make-icons.mjs
//
// The shapes and colours are those of assets/favicon.svg, copied here as numbers. Nothing is installed:
// each picture is drawn dot by dot and written as a PNG with Node's own zlib. No picture holds a word.
// The files are committed, since GitHub Pages does not build. tests/search-and-share.test.mjs draws
// them again and fails when a committed file is not what this makes.
// The folder's name begins with a dot, so GitHub Pages does not serve this file.

import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TILE = [0x11, 0x18, 0x27]; // #111827, the dark square behind the mark
const BLUE = [0x3b, 0x82, 0xf6]; // #3B82F6
const GREEN = [0x4a, 0xde, 0x80]; // #4ADE80

// The mark, in the 32 by 32 box of assets/favicon.svg: a cart drawn as one line, three bars and two wheels.
const MARK = [
  { line: [[4.6, 6.2], [8.6, 6.2], [11.6, 20.6], [27.2, 20.6]], width: 3.2, fill: BLUE },
  { rect: [13.4, 12.6, 4.2, 5], r: 1.1, fill: BLUE },
  { rect: [18.6, 8.6, 4.2, 9], r: 1.1, fill: BLUE },
  { rect: [23.8, 4.6, 4.2, 13], r: 1.1, fill: GREEN },
  { circle: [14.6, 26, 2.4], fill: BLUE },
  { circle: [25.6, 26, 2.4], fill: BLUE },
];

function inRect(x, y, [left, top, w, h], r) {
  const dx = Math.max(left + r - x, 0, x - (left + w - r));
  const dy = Math.max(top + r - y, 0, y - (top + h - r));
  return x >= left && x <= left + w && y >= top && y <= top + h && dx * dx + dy * dy <= r * r;
}

function nearLine(x, y, points, half) {
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    if ((x - ax - t * (bx - ax)) ** 2 + (y - ay - t * (by - ay)) ** 2 <= half * half) return true;
  }
  return false;
}

/** The colour of the mark at a point of its 32 by 32 box, or null where the mark is not. */
function markAt(x, y) {
  let fill = null;
  for (const shape of MARK) {
    if (shape.line ? nearLine(x, y, shape.line, shape.width / 2)
      : shape.rect ? inRect(x, y, shape.rect, shape.r)
        : (x - shape.circle[0]) ** 2 + (y - shape.circle[1]) ** 2 <= shape.circle[2] ** 2) fill = shape.fill;
  }
  return fill;
}

/**
 * One picture, as RGBA bytes. `box` is where the 32 by 32 box sits in the picture: its left, its top and its side,
 * in dots. `round` is the radius of the dark square's corners, in the box's own units: 7 for the tile, and null
 * for a picture that is dark from edge to edge.
 */
export function draw({ width, height, box, round }) {
  const [left, top, side] = box;
  const pixels = new Uint8Array(width * height * 4);
  const N = 4; // each dot is the mean of 16 points inside it
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < N; sy += 1) {
        for (let sx = 0; sx < N; sx += 1) {
          const x = ((px + (sx + 0.5) / N - left) * 32) / side;
          const y = ((py + (sy + 0.5) / N - top) * 32) / side;
          const dark = round === null || inRect(x, y, [0, 0, 32, 32], round);
          const fill = (x >= 0 && x <= 32 && y >= 0 && y <= 32 && markAt(x, y)) || (dark ? TILE : null);
          if (fill) { r += fill[0]; g += fill[1]; b += fill[2]; a += 1; }
        }
      }
      const at = (py * width + px) * 4;
      if (a) pixels.set([Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round((255 * a) / (N * N))], at);
    }
  }
  return pixels;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}

/** RGBA bytes as a PNG file: 8 bits a channel, every row written as it is (filter 0). */
export function png(pixels, width, height) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) rows.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Square PNG files as one .ico file. Each entry is `{ size, file }`. */
export function ico(entries) {
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ size, file }, i) => {
    const at = 6 + 16 * i;
    head.set([size, size, 0, 0], at);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(file.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += file.length;
  });
  return Buffer.concat([head, ...entries.map(({ file }) => file)]);
}

const tile = (size) => ({ width: size, height: size, box: [0, 0, size], round: 7 });

/** The sizes inside favicon.ico: a browser tab, a sharper tab, and a search result's small picture. */
export const ICO_SIZES = [16, 32, 48];

/**
 * Every PNG this makes, by the path it is served at.
 * - The tiles are assets/favicon.svg at a size: 96 is a multiple of 48, which one large search engine asks for.
 *   192 and 512 are what a phone's home screen takes from site.webmanifest.
 * - The maskable one is dark to its edges, with the mark inside the middle four fifths, so a phone may cut
 *   it to a circle.
 * - The share picture is 1200 by 630, the size the large chat and social apps draw a link's picture at.
 *   The mark stands in its middle on the tile's colour.
 */
export const PICTURES = {
  'assets/icon-96.png': tile(96),
  'assets/icon-192.png': tile(192),
  'assets/icon-512.png': tile(512),
  'assets/icon-maskable-512.png': { width: 512, height: 512, box: [88, 88, 336], round: null },
  'assets/share.png': { width: 1200, height: 630, box: [420, 135, 360], round: null },
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL('../', import.meta.url);
  for (const [path, spec] of Object.entries(PICTURES)) {
    writeFileSync(new URL(path, root), png(draw(spec), spec.width, spec.height));
    console.log(`${path}  ${spec.width} by ${spec.height}`);
  }
  writeFileSync(new URL('favicon.ico', root), ico(ICO_SIZES.map((size) => ({ size, file: png(draw(tile(size)), size, size) }))));
  console.log(`favicon.ico  ${ICO_SIZES.join(', ')}`);
}
