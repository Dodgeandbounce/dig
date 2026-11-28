// Tiny PNG reader/writer for the asset tools (no dependencies). Reads 8-bit greyscale, RGB,
// palette (with tRNS), grey+alpha and RGBA, non-interlaced, which covers every sheet we ship.
import zlib from 'node:zlib';

export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a png');
  let p = 8, w = 0, h = 0, depth = 0, ctype = 0, interlace = 0, pal = null, trns = null;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ctype = d[9]; interlace = d[12]; }
    else if (type === 'PLTE') pal = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (interlace) throw new Error('interlaced png');
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bitsPP = ch * depth, stride = Math.ceil((w * bitsPP) / 8), bpp = Math.max(1, bitsPP >> 3);
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[dst + x - bpp] : 0, b = y ? px[dst - stride + x] : 0, c = x >= bpp && y ? px[dst - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = v & 255;
    }
  }
  const out = Buffer.alloc(w * h * 4);
  const sample = (y, i) => { // i-th sample of the row (for depth < 8)
    if (depth === 8) return px[y * stride + i];
    if (depth === 16) return px[y * stride + i * 2];
    const bit = i * depth, byte = px[y * stride + (bit >> 3)];
    return (byte >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
  };
  const scale = depth < 8 && ctype !== 3 ? 255 / ((1 << depth) - 1) : 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    if (ctype === 3) { const k = sample(y, x); out[o] = pal[k * 3]; out[o + 1] = pal[k * 3 + 1]; out[o + 2] = pal[k * 3 + 2]; out[o + 3] = trns && k < trns.length ? trns[k] : 255; }
    else if (ctype === 0) { const v = sample(y, x) * scale; out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255; }
    else if (ctype === 4) { out[o] = out[o + 1] = out[o + 2] = sample(y, x * 2); out[o + 3] = sample(y, x * 2 + 1); }
    else if (ctype === 2) { out[o] = sample(y, x * 3); out[o + 1] = sample(y, x * 3 + 1); out[o + 2] = sample(y, x * 3 + 2); out[o + 3] = 255; }
    else { out[o] = sample(y, x * 4); out[o + 1] = sample(y, x * 4 + 1); out[o + 2] = sample(y, x * 4 + 2); out[o + 3] = sample(y, x * 4 + 3); }
  }
  return { w, h, data: out };
}

const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const l = Buffer.alloc(4); l.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([l, td, c]);
}
export function encodePng({ w, h, data }) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) data.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Old sheets that use a solid colour (cyan, magenta) instead of alpha: make that colour see-through. */
export function keyOut(img, [r, g, b]) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i] === r && d[i + 1] === g && d[i + 2] === b) d[i + 3] = 0;
  return img;
}

/**
 * Guess the frame grid of a sheet: the frame size whose boundaries cut through the fewest pixels
 * while the frames still look alike (sheets are strips of the same sprite). Returns { fw, fh }.
 */
export function guessFrames(img) {
  const { w, h, data } = img;
  const col = new Float64Array(w), row = new Float64Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) { col[x]++; row[y]++; }
  const axis = (prof, n, other) => {
    const total = prof.reduce((a, b) => a + b, 0) || 1;
    let best = n, bestScore = Infinity;
    for (let f = 8; f < n; f++) {
      if (n % f) continue;
      const k = n / f;
      if (k > 64) continue;
      // how full the cut lines are, relative to an average line
      let cut = 0;
      for (let j = 1; j < k; j++) cut += prof[j * f] + prof[j * f - 1];
      const cutRatio = cut / (2 * (k - 1)) / (total / n);
      // do the frames look alike? (correlate each frame's profile with the first non-empty one)
      const seg = (j) => Array.from(prof.subarray(j * f, (j + 1) * f));
      const segs = Array.from({ length: k }, (_, j) => seg(j)).filter((s) => s.some((v) => v > 0));
      let sim = 0;
      if (segs.length > 1) {
        const a = segs[0];
        for (const s of segs.slice(1)) { let num = 0, da = 0, db = 0; for (let i = 0; i < f; i++) { num += a[i] * s[i]; da += a[i] * a[i]; db += s[i] * s[i]; } sim += num / (Math.sqrt(da * db) || 1); }
        sim /= segs.length - 1;
      }
      const score = cutRatio * 1.0 + (1 - sim) * 0.8 - Math.min(k, 8) * 0.01;
      if (cutRatio < 0.35 && score < bestScore) { bestScore = score; best = f; }
    }
    return best;
  };
  return { fw: axis(col, w, h), fh: axis(row, h, w) };
}

/** Which frames of the grid have anything in them, row by row. */
export function frameMap(img, fw, fh) {
  const { w, h, data } = img, cols = Math.floor(w / fw), rows = Math.floor(h / fh);
  const out = [];
  for (let r = 0; r < rows; r++) {
    const line = [];
    for (let c = 0; c < cols; c++) {
      let n = 0;
      for (let y = r * fh; y < (r + 1) * fh && n < 4; y++) for (let x = c * fw; x < (c + 1) * fw; x++) if (data[(y * w + x) * 4 + 3] > 24) { n++; if (n >= 4) break; }
      line.push(n >= 4);
    }
    out.push(line);
  }
  return out;
}
