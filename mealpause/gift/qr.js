/**
 * ══ THE CAMERA CODE — a QR code of a text, for the gift page and the cards ═════════════════════════════════════════
 *
 * Written for this from the standard (ISO/IEC 18004), so nothing is asked of another host and no package is needed. The
 * gift page carries a byte-for-byte copy, so it uses only what a browser has. It writes the text as UTF-8 bytes, at error
 * level L (the page) or M (the cards), in the smallest size that holds it.
 *
 * `tests/qr.test.mjs` has every size read back by Apple's own reader, which shares no code with this file.
 */

/** Error-correction bytes in each block, and the number of blocks, for versions 1 to 40. */
const LEVELS = {
  L: {
    bits: 1,
    ecc: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  },
  M: {
    bits: 0,
    ecc: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  },
};

/** The bytes a version holds in all, data and error correction together. */
function totalBytes(version) {
  let squares = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const n = Math.floor(version / 7) + 2;
    squares -= (25 * n - 10) * n - 55;
    if (version >= 7) squares -= 36;
  }
  return Math.floor(squares / 8);
}

/** Multiplication in the field the error correction works in, GF(256) with 0x11D. */
function times(a, b) {
  let r = 0;
  for (let i = 7; i >= 0; i--) {
    r = (r << 1) ^ ((r >> 7) * 0x11d);
    if ((b >> i) & 1) r ^= a;
  }
  return r;
}

/** The error-correction bytes of one block: the remainder of a division (Reed–Solomon). */
function correction(data, count) {
  const divisor = new Uint8Array(count);
  divisor[count - 1] = 1;
  for (let i = 0, root = 1; i < count; i++, root = times(root, 2)) {
    for (let j = 0; j < count; j++) divisor[j] = times(divisor[j], root) ^ (j + 1 < count ? divisor[j + 1] : 0);
  }
  const rest = new Uint8Array(count);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest.copyWithin(0, 1);
    rest[count - 1] = 0;
    for (let j = 0; j < count; j++) rest[j] ^= times(divisor[j], factor);
  }
  return rest;
}

/** The text as the code's bytes: a header, the text, padding, and the blocks shuffled together with their corrections. */
function codeBytes(text, version, level) {
  const total = totalBytes(version);
  const blocks = level.blocks[version - 1];
  const ecc = level.ecc[version - 1];
  const room = total - blocks * ecc;
  const bits = [];
  const put = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  put(4, 4); // "bytes follow"
  put(text.length, version < 10 ? 8 : 16);
  for (const b of text) put(b, 8);
  put(0, Math.min(4, room * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < room; pad ^= 0xec ^ 0x11) data.push(pad);

  const short = Math.floor(room / blocks);
  const shortBlocks = blocks - (room % blocks);
  const parts = [];
  for (let b = 0, at = 0; b < blocks; b++) {
    const piece = data.slice(at, (at += short + (b < shortBlocks ? 0 : 1)));
    parts.push({ piece, fix: correction(piece, ecc) });
  }
  const out = [];
  for (let i = 0; i <= short; i++) for (const { piece } of parts) if (i < piece.length) out.push(piece[i]);
  for (let i = 0; i < ecc; i++) for (const { fix } of parts) out.push(fix[i]);
  return out;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** How hard a pattern is to read, by the standard's four rules; the mask with the lowest figure is used. */
function penalty(grid) {
  const n = grid.length;
  let score = 0;
  let dark = 0;
  for (const across of [true, false]) {
    for (let a = 0; a < n; a++) {
      let line = '';
      for (let b = 0; b < n; b++) line += (across ? grid[a][b] : grid[b][a]) ? '1' : '0';
      for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
      // a shape like a corner mark, with four light squares on one side; the margin outside the code counts as light
      const wide = `0000${line}0000`;
      for (let i = 0; i + 11 <= wide.length; i++) {
        const eleven = wide.slice(i, i + 11);
        if (eleven === '10111010000' || eleven === '00001011101') score += 40;
      }
    }
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (grid[y][x]) dark++;
      if (y && x && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}

/**
 * The code as rows of true (dark) and false, or null when the text does not fit in `largest`.
 *
 * @param {string} words
 * @param {'L' | 'M'} levelName
 * @param {number} [largest] the largest version allowed, 40 by default (177 squares a side)
 * @returns {boolean[][] | null}
 */
export function qrGrid(words, levelName, largest = 40) {
  const level = LEVELS[levelName];
  const text = new TextEncoder().encode(words);
  let version = 1;
  const holds = (v) => totalBytes(v) - level.blocks[v - 1] * level.ecc[v - 1] - (v < 10 ? 2 : 3);
  while (version <= largest && holds(version) < text.length) version++;
  if (version > largest) return null;

  const n = 4 * version + 17;
  const grid = Array.from({ length: n }, () => Array(n).fill(false));
  const fixed = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= n || y >= n) return;
    grid[y][x] = Boolean(dark);
    fixed[y][x] = true;
  };

  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  if (version > 1) {
    const count = Math.floor(version / 7) + 2;
    const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
    const places = [6];
    for (let at = n - 7; places.length < count; at -= step) places.splice(1, 0, at);
    places.forEach((cy, i) => places.forEach((cx, j) => {
      const corner = (i === 0 && j === 0) || (i === 0 && j === count - 1) || (i === count - 1 && j === 0);
      if (corner) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, (bits >> i) & 1);
      set(b, a, (bits >> i) & 1);
    }
  }
  const format = (mask) => {
    const data = (level.bits << 3) | mask;
    let rest = data;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const bits = ((data << 10) | rest) ^ 0x5412;
    const bit = (i) => (bits >> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0); // keeps the places free

  const bytes = codeBytes(text, version, level);
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < n; v++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? n - 1 - v : v;
        if (!fixed[y][x] && i < bytes.length * 8) {
          grid[y][x] = ((bytes[i >> 3] >> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
    }
  }

  const flip = (mask) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x];
  };
  let best = 0;
  let lowest = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    format(mask);
    const score = penalty(grid);
    if (score < lowest) [best, lowest] = [mask, score];
    flip(mask); // the same squares again: back as it was
  }
  flip(best);
  format(best);
  return grid;
}

/** The dark squares as the `d` of one SVG path, drawn with a line one square wide, as the design draws them. */
export function qrPath(grid) {
  return grid.flatMap((row, y) => [...row.map((dark) => (dark ? '1' : '0')).join('').matchAll(/1+/g)].map((run) => `M${run.index} ${y}.5h${run[0].length}`)).join('');
}
