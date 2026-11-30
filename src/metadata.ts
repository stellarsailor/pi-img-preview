import { LIMITS } from "./config.js";

export interface ImageInfo {
  format: "png" | "jpeg" | "gif" | "webp";
  width: number;
  height: number;
}

function dimensions(format: ImageInfo["format"], width: number, height: number): ImageInfo {
  if (!width || !height || width * height > LIMITS.pixels) throw new Error("Image pixel limit exceeded");
  return { format, width, height };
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
    while (offset + 3 < b.length) {
      if (b[offset++] !== 0xff) break;
      while (b[offset] === 0xff) offset++;
      const marker = b[offset++];
      if (marker === undefined || marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > b.length) break;
      const size = b.readUInt16BE(offset);
      if (size < 2 || offset + size > b.length) break;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (size < 8) break;
        return dimensions("jpeg", b.readUInt16BE(offset + 5), b.readUInt16BE(offset + 3));
      }
      offset += size;
    }
    throw new Error("Invalid or unsupported JPEG frame");
  }
  if (b.length >= 20 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    if (b.readUInt32LE(4) + 8 !== b.length) throw new Error("Invalid WebP container size");
    let canvas: ImageInfo | undefined;
    let frame: ImageInfo | undefined;
    let offset = 12;
    for (; offset + 8 <= b.length;) {
      const chunk = b.toString("ascii", offset, offset + 4);
      const size = b.readUInt32LE(offset + 4);
      const start = offset + 8;
      if (start + size + (size & 1) > b.length) throw new Error("Invalid WebP chunk");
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
    if (offset !== b.length) throw new Error("Invalid WebP trailing bytes");
    if (frame && (!canvas || (frame.width === canvas.width && frame.height === canvas.height))) return frame;
    throw new Error("Invalid WebP frame");
  }
  throw new Error("Not a supported PNG, JPEG, GIF, or WebP image");
}
