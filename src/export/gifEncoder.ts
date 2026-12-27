/**
 * Zero-dependency, pure-TypeScript animated GIF89a encoder.
 * Uses a fast 6×6×6 RGB web-safe-like palette (216 colors + 40 grays) and LZW compression
 * so Eigenblick can export looping presentation GIFs 100% locally in the browser/Electron.
 */

function buildPalette(): Uint8Array {
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  const levels = [0, 51, 102, 153, 204, 255];
  for (const r of levels) {
    for (const g of levels) {
      for (const b of levels) {
        pal[idx++] = r;
        pal[idx++] = g;
        pal[idx++] = b;
      }
    }
  }
  // Fill remaining 40 slots with a smooth grayscale ramp
  for (let i = 0; i < 40; i += 1) {
    const v = Math.round((i / 39) * 255);
    pal[idx++] = v;
    pal[idx++] = v;
    pal[idx++] = v;
  }
  return pal;
}

const GLOBAL_PALETTE = buildPalette();

function quantizeRgbaToIndices(rgba: Uint8ClampedArray, pixelCount: number): Uint8Array {
  const out = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const o = i * 4;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    const ri = Math.min(5, Math.round(r / 51));
    const gi = Math.min(5, Math.round(g / 51));
    const bi = Math.min(5, Math.round(b / 51));
    out[i] = ri * 36 + gi * 6 + bi;
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const out: number[] = [];

  let curBits = 0;
  let curByte = 0;
  let subBlock: number[] = [];

  const flushSubBlock = () => {
    if (subBlock.length === 0) return;
    out.push(subBlock.length);
    for (const b of subBlock) out.push(b);
    subBlock = [];
  };

  const writeCode = (code: number, width: number) => {
    curByte |= code << curBits;
    curBits += width;
    while (curBits >= 8) {
      subBlock.push(curByte & 0xff);
      if (subBlock.length === 255) flushSubBlock();
      curByte >>>= 8;
      curBits -= 8;
    }
  };

  // Use clear-reset LZW with simple hash table for speed & small size
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map<number, number>();

  const reset = () => {
    dict = new Map();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeCode(clearCode, codeSize);
  let prefix = indices[0] ?? 0;

  for (let i = 1; i < indices.length; i += 1) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      writeCode(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode);
        nextCode += 1;
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize += 1;
        }
      } else {
        writeCode(clearCode, codeSize);
        reset();
      }
      prefix = k;
    }
  }

  writeCode(prefix, codeSize);
  writeCode(eoiCode, codeSize);
  if (curBits > 0) {
    subBlock.push(curByte & 0xff);
  }
  flushSubBlock();
  out.push(0); // block terminator
  return out;
}

export function encodeAnimatedGif(
  width: number,
  height: number,
  framesRgba: Uint8ClampedArray[],
  delayMs = 80
): Uint8Array {
  const bytes: number[] = [];
  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i += 1) bytes.push(s.charCodeAt(i));
  };
  const pushU16 = (v: number) => {
    bytes.push(v & 0xff, (v >> 8) & 0xff);
  };

  // Header GIF89a
  pushStr('GIF89a');
  // Logical Screen Descriptor
  pushU16(width);
  pushU16(height);
  bytes.push(0xf7, 0, 0); // Global color table flag=1, 8-bit color, 256 colors
  // Global Color Table
  for (let i = 0; i < GLOBAL_PALETTE.length; i += 1) bytes.push(GLOBAL_PALETTE[i]);

  // Netscape looping application extension (infinite loop)
  bytes.push(0x21, 0xff, 0x0b);
  pushStr('NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

  const delayCs = Math.max(2, Math.round(delayMs / 10));
  const pixelCount = width * height;

  for (const rgba of framesRgba) {
    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x04);
    pushU16(delayCs);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    bytes.push(0x00);

    // LZW Image Data
    bytes.push(8); // min code size
    const indices = quantizeRgbaToIndices(rgba, pixelCount);
    const lzw = lzwEncode(indices, 8);
    for (let i = 0; i < lzw.length; i += 1) bytes.push(lzw[i]);
  }

  // Trailer
  bytes.push(0x3b);
  return new Uint8Array(bytes);
}
