/**
 * Minimal QR Code encoder (byte mode, error correction L or M, versions
 * 1-10, automatic mask selection). Written for the piece labels (TRK-02):
 * no dependency, works offline. Returns the module matrix; drawing is up to
 * the caller. Algorithm per ISO/IEC 18004.
 */

export type QrMatrix = boolean[][];
export type QrLevel = "L" | "M";

const MAX_VERSION = 10;

// Index = version (0 unused).
const ECC_PER_BLOCK: Record<QrLevel, number[]> = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
};
const NUM_BLOCKS: Record<QrLevel, number[]> = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
};

function utf8(text: string): number[] {
  const out: number[] = [];
  for (const ch of Array.from(text)) {
    const cp = ch.codePointAt(0) as number;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000)
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 63),
        0x80 | ((cp >> 6) & 63),
        0x80 | (cp & 63),
      );
  }
  return out;
}

function rawDataModules(ver: number): number {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

function dataCodewords(ver: number, level: QrLevel): number {
  return (
    Math.floor(rawDataModules(ver) / 8) -
    ECC_PER_BLOCK[level][ver] * NUM_BLOCKS[level][ver]
  );
}

/** Largest payload in bytes that fits `level`. */
export function qrCapacity(level: QrLevel = "M"): number {
  const bits = dataCodewords(MAX_VERSION, level) * 8 - 4 - 16;
  return Math.floor(bits / 8);
}

// ---- Reed-Solomon over GF(256), polynomial 0x11D

const EXP: number[] = [];
const LOG: number[] = new Array(256).fill(0);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly; // leading coefficient 1 first
}

function rsRemainder(data: number[], degree: number): number[] {
  const gen = rsGenerator(degree);
  const rem = new Array(degree).fill(0);
  for (const b of data) {
    const factor = b ^ rem[0];
    rem.shift();
    rem.push(0);
    for (let i = 0; i < degree; i++) rem[i] ^= gfMul(gen[i + 1], factor);
  }
  return rem;
}

// ---- bit buffer

function appendBits(bits: number[], value: number, length: number) {
  for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
}

function buildCodewords(
  bytes: number[],
  ver: number,
  level: QrLevel,
): number[] {
  const capacity = dataCodewords(ver, level);
  const bits: number[] = [];
  appendBits(bits, 0b0100, 4); // byte mode
  appendBits(bits, bytes.length, ver < 10 ? 8 : 16);
  for (const b of bytes) appendBits(bits, b, 8);
  const capBits = capacity * 8;
  appendBits(bits, 0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    data.push(v);
  }
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11)
    data.push(pad);

  // Split into blocks, add ECC, interleave.
  const numBlocks = NUM_BLOCKS[level][ver];
  const eccLen = ECC_PER_BLOCK[level][ver];
  const rawCodewords = Math.floor(rawDataModules(ver) / 8);
  const numShort = numBlocks - (rawCodewords % numBlocks);
  const shortLen = Math.floor(rawCodewords / numBlocks);
  const blocks: number[][] = [];
  const eccs: number[][] = [];
  let k = 0;
  for (let i = 0; i < numBlocks; i++) {
    const len = shortLen - eccLen + (i < numShort ? 0 : 1);
    const block = data.slice(k, k + len);
    k += len;
    blocks.push(block);
    eccs.push(rsRemainder(block, eccLen));
  }
  const result: number[] = [];
  for (let i = 0; i < blocks[blocks.length - 1].length; i++)
    for (let j = 0; j < numBlocks; j++)
      if (i < blocks[j].length) result.push(blocks[j][i]);
  for (let i = 0; i < eccLen; i++)
    for (let j = 0; j < numBlocks; j++) result.push(eccs[j][i]);
  return result;
}

// ---- matrix construction

function alignmentPositions(ver: number): number[] {
  if (ver === 1) return [];
  const num = Math.floor(ver / 7) + 2;
  const size = ver * 4 + 17;
  const step =
    ver === 32 ? 26 : Math.ceil((size - 13) / (num * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < num; pos -= step)
    result.splice(1, 0, pos);
  return result;
}

function formatBits(level: QrLevel, mask: number): number {
  const lvl = level === "L" ? 1 : 0; // M = 0
  const data = (lvl << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(ver: number): number {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (ver << 12) | rem;
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penalty(m: QrMatrix): number {
  const n = m.length;
  let score = 0;
  // Rule 1: runs of 5+ in rows and columns.
  for (let dir = 0; dir < 2; dir++) {
    for (let i = 0; i < n; i++) {
      let run = 1;
      for (let j = 1; j < n; j++) {
        const a = dir ? m[j][i] : m[i][j];
        const b = dir ? m[j - 1][i] : m[i][j - 1];
        if (a === b) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
  }
  // Rule 2: 2x2 blocks.
  for (let r = 0; r < n - 1; r++)
    for (let c = 0; c < n - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1])
        score += 3;
    }
  // Rule 3: finder-like patterns.
  const pat = [true, false, true, true, true, false, true];
  for (let dir = 0; dir < 2; dir++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j + 6 < n; j++) {
        let ok = true;
        for (let k = 0; k < 7 && ok; k++)
          if ((dir ? m[j + k][i] : m[i][j + k]) !== pat[k]) ok = false;
        if (!ok) continue;
        const get = (x: number) =>
          x < 0 || x >= n ? false : dir ? m[x][i] : m[i][x];
        const lightBefore = [1, 2, 3, 4].every((d) => !get(j - d));
        const lightAfter = [7, 8, 9, 10].every((d) => !get(j + d));
        if (lightBefore || lightAfter) score += 40;
      }
  // Rule 4: dark balance.
  let dark = 0;
  for (const row of m) for (const v of row) if (v) dark++;
  const k = Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1;
  score += Math.max(0, k) * 10;
  return score;
}

/**
 * Encode text (UTF-8) as a QR symbol. Picks the smallest version at level
 * `level`; throws when the text does not fit version 10.
 */
export function encodeQr(text: string, level: QrLevel = "M"): QrMatrix {
  const bytes = utf8(text);
  let ver = 1;
  for (; ver <= MAX_VERSION; ver++) {
    const cap = dataCodewords(ver, level) * 8;
    if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap) break;
  }
  if (ver > MAX_VERSION) throw new Error("QR payload too long");
  const codewords = buildCodewords(bytes, ver, level);
  const size = ver * 4 + 17;
  const modules: QrMatrix = Array.from({ length: size }, () =>
    new Array(size).fill(false),
  );
  const isFn: boolean[][] = Array.from({ length: size }, () =>
    new Array(size).fill(false),
  );
  const setFn = (r: number, c: number, v: boolean) => {
    modules[r][c] = v;
    isFn[r][c] = true;
  };

  // Timing
  for (let i = 0; i < size; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }
  // Finders + separators
  const finder = (cr: number, cc: number) => {
    for (let dr = -4; dr <= 4; dr++)
      for (let dc = -4; dc <= 4; dc++) {
        const r = cr + dr;
        const c = cc + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const d = Math.max(Math.abs(dr), Math.abs(dc));
        setFn(r, c, d !== 2 && d !== 4);
      }
  };
  finder(3, 3);
  finder(3, size - 4);
  finder(size - 4, 3);
  // Alignment
  const pos = alignmentPositions(ver);
  for (let i = 0; i < pos.length; i++)
    for (let j = 0; j < pos.length; j++) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === pos.length - 1) ||
        (i === pos.length - 1 && j === 0)
      )
        continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++)
          setFn(
            pos[i] + dr,
            pos[j] + dc,
            Math.max(Math.abs(dr), Math.abs(dc)) !== 1,
          );
    }
  // Reserve format areas (drawn later) and version info.
  const drawFormat = (mask: number) => {
    const bits = formatBits(level, mask);
    const bit = (i: number) => ((bits >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) setFn(i, 8, bit(i));
    setFn(7, 8, bit(6));
    setFn(8, 8, bit(7));
    setFn(8, 7, bit(8));
    for (let i = 9; i < 15; i++) setFn(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) setFn(8, size - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) setFn(size - 15 + i, 8, bit(i));
    setFn(size - 8, 8, true); // dark module
  };
  drawFormat(0);
  if (ver >= 7) {
    const bits = versionBits(ver);
    for (let i = 0; i < 18; i++) {
      const v = ((bits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, v);
      setFn(b, a, v);
    }
  }
  // Data placement (zigzag)
  let bitIndex = 0;
  const total = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? size - 1 - vert : vert;
        if (isFn[r][c]) continue;
        if (bitIndex < total) {
          modules[r][c] =
            ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) !== 0;
          bitIndex++;
        }
      }
    }
  }
  // Choose the mask.
  let best = -1;
  let bestScore = Infinity;
  let bestMatrix: QrMatrix = modules;
  for (let mask = 0; mask < 8; mask++) {
    const m = modules.map((row) => row.slice());
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++)
        if (!isFn[r][c] && maskBit(mask, r, c)) m[r][c] = !m[r][c];
    // format bits for this mask
    const saved = modules;
    const bits = formatBits(level, mask);
    const bit = (i: number) => ((bits >>> i) & 1) !== 0;
    const put = (r: number, c: number, v: boolean) => (m[r][c] = v);
    for (let i = 0; i <= 5; i++) put(i, 8, bit(i));
    put(7, 8, bit(6));
    put(8, 8, bit(7));
    put(8, 7, bit(8));
    for (let i = 9; i < 15; i++) put(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) put(8, size - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) put(size - 15 + i, 8, bit(i));
    put(size - 8, 8, true);
    void saved;
    const s = penalty(m);
    if (s < bestScore) {
      bestScore = s;
      best = mask;
      bestMatrix = m;
    }
  }
  void best;
  return bestMatrix;
}
