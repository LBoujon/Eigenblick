import type { Atom, Bond, CameraProjection, RenderSettings, Vec3 } from '../types';

export const EIGENBLICK_PNG_KEYWORD = 'EigenblickProject';
export const EIGENBLICK_META_VERSION = 1;

export interface CameraPose {
  pos: Vec3;
  target: Vec3;
  up: Vec3;
  zoom?: number;
}

export interface EigenblickPngPayload {
  v: number;
  app: 'Eigenblick';
  name: string;
  atoms: Atom[];
  customBonds?: Bond[] | null;
  settings?: Partial<RenderSettings>;
  projection?: CameraProjection;
  camera?: CameraPose | null;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 33) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function buildITxtChunk(keyword: string, text: string): Uint8Array {
  const enc = new TextEncoder();
  const keyBytes = enc.encode(keyword);
  const textBytes = enc.encode(text);
  const dataLen = keyBytes.length + 5 + textBytes.length;
  const chunk = new Uint8Array(12 + dataLen);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, dataLen, false);
  chunk[4] = 0x69; // 'i'
  chunk[5] = 0x54; // 'T'
  chunk[6] = 0x58; // 'X'
  chunk[7] = 0x74; // 't'
  let p = 8;
  chunk.set(keyBytes, p);
  p += keyBytes.length;
  chunk[p++] = 0; // null separator after keyword
  chunk[p++] = 0; // compression flag (uncompressed)
  chunk[p++] = 0; // compression method
  chunk[p++] = 0; // language tag terminator
  chunk[p++] = 0; // translated keyword terminator
  chunk.set(textBytes, p);
  view.setUint32(8 + dataLen, crc32(chunk.subarray(4, 8 + dataLen)), false);
  return chunk;
}

/** Embed an Eigenblick scene payload inside a PNG byte buffer as an iTXt chunk right after IHDR. */
export function injectPngProjectBytes(src: Uint8Array, payload: EigenblickPngPayload): Uint8Array {
  if (!hasPngSignature(src)) return src;
  const json = JSON.stringify({
    ...payload,
    v: EIGENBLICK_META_VERSION,
    app: 'Eigenblick',
  });
  const chunk = buildITxtChunk(EIGENBLICK_PNG_KEYWORD, json);
  const insertAt = 33; // 8-byte signature + 25-byte IHDR
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, insertAt), 0);
  out.set(chunk, insertAt);
  out.set(src.subarray(insertAt), insertAt + chunk.length);
  return out;
}

/** Converts a PNG data URL into a Blob with embedded EigenblickProject metadata. */
export function dataUrlToPngBlobWithMeta(dataUrl: string, payload: EigenblickPngPayload): Blob {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const out = injectPngProjectBytes(bytes, payload);
  return new Blob([out.buffer as ArrayBuffer], { type: 'image/png' });
}

/** Extract an embedded EigenblickProject payload from a PNG byte buffer (returns null if absent). */
export function extractPngProjectBytes(src: Uint8Array): EigenblickPngPayload | null {
  if (!hasPngSignature(src)) return null;
  const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const dec = new TextDecoder('utf-8');
  const keyBytes = new TextEncoder().encode(EIGENBLICK_PNG_KEYWORD);
  let offset = 8;
  while (offset + 12 <= src.length) {
    const len = view.getUint32(offset, false);
    const type = String.fromCharCode(src[offset + 4], src[offset + 5], src[offset + 6], src[offset + 7]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > src.length) break;
    if (type === 'iTXt' || type === 'tEXt') {
      if (len > keyBytes.length + 1 && src[dataStart + keyBytes.length] === 0) {
        let matches = true;
        for (let i = 0; i < keyBytes.length; i += 1) {
          if (src[dataStart + i] !== keyBytes[i]) {
            matches = false;
            break;
          }
        }
        if (matches) {
          let textStart = dataStart + keyBytes.length + 1;
          if (type === 'iTXt') {
            if (textStart + 2 > dataEnd) return null;
            const compFlag = src[textStart];
            if (compFlag !== 0) return null;
            textStart += 2; // compression flag + method
            while (textStart < dataEnd && src[textStart] !== 0) textStart += 1;
            textStart += 1; // language tag null
            while (textStart < dataEnd && src[textStart] !== 0) textStart += 1;
            textStart += 1; // translated keyword null
          }
          if (textStart <= dataEnd) {
            try {
              const parsed = JSON.parse(dec.decode(src.subarray(textStart, dataEnd))) as Partial<EigenblickPngPayload>;
              if (parsed && parsed.app === 'Eigenblick' && Array.isArray(parsed.atoms)) {
                return parsed as EigenblickPngPayload;
              }
            } catch {
              return null;
            }
          }
        }
      }
    }
    if (type === 'IEND') break;
    offset = dataEnd + 4;
  }
  return null;
}
