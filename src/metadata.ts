import { LIMITS } from "./config.js";

export type ExifOrientation = 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface ImageInfo {
  format: "png" | "jpeg" | "gif" | "webp";
  width: number;
  height: number;
  orientation?: ExifOrientation;
}

function dimensions(format: ImageInfo["format"], width: number, height: number): ImageInfo {
  if (!width || !height || width * height > LIMITS.pixels) throw new Error("Image pixel limit exceeded");
  return { format, width, height };
}

function readExifOrientation(b: Buffer, start: number, end: number): (1 | ExifOrientation) | undefined {
  // EXIF APP1 payload: "Exif\0\0" (6 bytes) + TIFF header (8 bytes).
  if (end - start < 14) return undefined;
  if (b[start] !== 0x45 || b[start + 1] !== 0x78 || b[start + 2] !== 0x69 ||
      b[start + 3] !== 0x66 || b[start + 4] !== 0x00 || b[start + 5] !== 0x00) {
    return undefined;
  }
  const tiff = start + 6;
  const b0 = b[tiff], b1 = b[tiff + 1];
  let le: boolean;
  if (b0 === 0x49 && b1 === 0x49) le = true;
  else if (b0 === 0x4d && b1 === 0x4d) le = false;
  else return undefined;

  const readU16 = (pos: number) => le ? b.readUInt16LE(pos) : b.readUInt16BE(pos);
  const readU32 = (pos: number) => le ? b.readUInt32LE(pos) : b.readUInt32BE(pos);
  if (readU16(tiff + 2) !== 0x002a) return undefined;

  const ifdOffset = readU32(tiff + 4);
  if (ifdOffset < 8) return undefined;
  const ifd = tiff + ifdOffset;
  if (ifd + 2 > end) return undefined;

  const entryCount = readU16(ifd);
  const maxEntries = Math.min(entryCount, Math.floor((end - ifd - 2) / 12));
  for (let i = 0; i < maxEntries; i++) {
    const entry = ifd + 2 + i * 12;
    if (readU16(entry) !== 0x0112) continue;
    if (readU16(entry + 2) !== 3 || readU32(entry + 4) !== 1) return undefined;
    const value = readU16(entry + 8);
    return value >= 1 && value <= 8 ? value as 1 | ExifOrientation : undefined;
  }
  return undefined;
}

export function orientRgba<T extends ArrayBufferLike = ArrayBuffer>(
  pixels: Uint8Array<T>,
  width: number,
  height: number,
  orientation?: number,
): { width: number; height: number; pixels: Uint8Array<ArrayBuffer | T> } {
  if (!orientation || orientation < 2 || orientation > 8 || !Number.isInteger(orientation)) {
    return { width, height, pixels };
  }
  const swapped = orientation >= 5;
  const outWidth = swapped ? height : width;
  const outHeight = swapped ? width : height;
  const out = new Uint8Array(outWidth * outHeight * 4);
  let dst = 0;
  for (let dy = 0; dy < outHeight; dy++) {
    for (let dx = 0; dx < outWidth; dx++) {
      let sx: number;
      let sy: number;
      switch (orientation) {
        case 2: sx = width - 1 - dx; sy = dy; break;
        case 3: sx = width - 1 - dx; sy = height - 1 - dy; break;
        case 4: sx = dx; sy = height - 1 - dy; break;
        case 5: sx = dy; sy = dx; break;
        case 6: sx = dy; sy = height - 1 - dx; break;
        case 7: sx = width - 1 - dy; sy = height - 1 - dx; break;
        case 8: sx = width - 1 - dy; sy = dx; break;
        default: sx = dx; sy = dy; break;
      }
      const src = (sy * width + sx) * 4;
      out[dst] = pixels[src]!;
      out[dst + 1] = pixels[src + 1]!;
      out[dst + 2] = pixels[src + 2]!;
      out[dst + 3] = pixels[src + 3]!;
      dst += 4;
    }
  }
  return { width: outWidth, height: outHeight, pixels: out };
}

// Inspect headers before asking the decoder to allocate a full image.
export function inspectImage(bytes: Uint8Array): ImageInfo {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length > LIMITS.fileBytes) throw new Error("Image file limit exceeded");
  if (b.length >= 33 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      b.readUInt32BE(8) === 13 && b.toString("ascii", 12, 16) === "IHDR") {
    return dimensions("png", b.readUInt32BE(16), b.readUInt32BE(20));
  }
  if (b.length >= 13 && /^(GIF87a|GIF89a)$/.test(b.toString("ascii", 0, 6))) {
    const info = dimensions("gif", b.readUInt16LE(6), b.readUInt16LE(8));
    let offset = 13 + ((b[10]! & 0x80) ? 3 * (1 << ((b[10]! & 7) + 1)) : 0);
    while (offset < b.length) {
      if (b[offset] === 0x2c && offset + 10 <= b.length) {
        const left = b.readUInt16LE(offset + 1), top = b.readUInt16LE(offset + 3);
        const frame = dimensions("gif", b.readUInt16LE(offset + 5), b.readUInt16LE(offset + 7));
        if (left + frame.width > info.width || top + frame.height > info.height) {
          throw new Error("GIF frame exceeds its canvas");
        }
        return info;
      }
      if (b[offset] !== 0x21) break;
      offset += 2;
      while (offset < b.length && b[offset] !== 0) offset += 1 + b[offset]!;
      offset++;
    }
    throw new Error("Invalid GIF frame");
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let offset = 2;
    let frame: ImageInfo | undefined;
    let orientation: (1 | ExifOrientation) | undefined;
    while (offset + 3 < b.length) {
      if (b[offset++] !== 0xff) break;
      while (b[offset] === 0xff) offset++;
      const marker = b[offset++];
      if (marker === undefined || marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > b.length) break;
      const size = b.readUInt16BE(offset);
      if (size < 2 || offset + size > b.length) break;
      if (marker === 0xe1 && orientation === undefined) {
        orientation = readExifOrientation(b, offset + 2, offset + size);
      } else if (!frame && (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)) {
        if (size < 8) break;
        frame = dimensions("jpeg", b.readUInt16BE(offset + 5), b.readUInt16BE(offset + 3));
      }
      if (frame && orientation !== undefined) break;
      offset += size;
    }
    if (frame) return orientation && orientation !== 1 ? { ...frame, orientation } : frame;
    throw new Error("Invalid or unsupported JPEG frame");
  }
  if (b.length >= 20 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    if (b.readUInt32LE(4) + 8 !== b.length) throw new Error("Invalid WebP container size");
    let canvas: ImageInfo | undefined;
    let frame: ImageInfo | undefined;
    for (let offset = 12; offset + 8 <= b.length;) {
      const chunk = b.toString("ascii", offset, offset + 4);
      const size = b.readUInt32LE(offset + 4);
      const start = offset + 8;
      if (start + size > b.length) throw new Error("Invalid WebP chunk");
      if (chunk === "VP8X" && size >= 10) {
        // shortcut: animated WebP is rejected; add a bounded first-frame decoder if needed.
        if (b[start]! & 2) throw new Error("Animated WebP is not supported");
        canvas = dimensions("webp", b.readUIntLE(start + 4, 3) + 1, b.readUIntLE(start + 7, 3) + 1);
      } else if (chunk === "VP8 " && size >= 10 && b.subarray(start + 3, start + 6).equals(Buffer.from([157, 1, 42]))) {
        frame = dimensions("webp", b.readUInt16LE(start + 6) & 0x3fff, b.readUInt16LE(start + 8) & 0x3fff);
      } else if (chunk === "VP8L" && size >= 5 && b[start] === 0x2f) {
        const bits = b.readUInt32LE(start + 1);
        frame = dimensions("webp", (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
      }
      offset = start + size + (size & 1);
    }
    if (frame && (!canvas || (frame.width === canvas.width && frame.height === canvas.height))) return frame;
    throw new Error("Invalid WebP frame");
  }
  throw new Error("Not a supported PNG, JPEG, GIF, or WebP image");
}
