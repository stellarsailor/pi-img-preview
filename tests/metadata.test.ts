import { describe, expect, it } from "vitest";
import { LIMITS } from "../src/config.js";
import { inspectImage } from "../src/metadata.js";
import { animatedGif, encoded, raster } from "./helpers.js";

describe("content validation before decoding", () => {
  it.each(["png", "jpeg", "webp"] as const)("identifies real %s content and dimensions", (format) => {
    expect(inspectImage(encoded(format, raster(8, 6)))).toEqual({ format, width: 8, height: 6 });
  });

  it("identifies GIF canvas dimensions and rejects frames larger than the canvas", () => {
    const bytes = animatedGif();
    expect(inspectImage(bytes)).toEqual({ format: "gif", width: 1, height: 1 });
    bytes.writeUInt16LE(100, 19 + 5);
    expect(() => inspectImage(bytes)).toThrow(/canvas/);
  });

  it("rejects oversized PNG, JPEG, GIF and WebP headers before any pixel allocation", () => {
    const png = encoded();
    png.writeUInt32BE(LIMITS.pixels + 1, 16);
    expect(() => inspectImage(png)).toThrow(/pixel limit/);
    const jpeg = encoded("jpeg");
    const sof = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
    expect(sof).toBeGreaterThan(0);
    jpeg.writeUInt16BE(65535, sof + 5);
    jpeg.writeUInt16BE(65535, sof + 7);
    expect(() => inspectImage(jpeg)).toThrow(/pixel limit/);
    const gif = animatedGif();
    gif.writeUInt16LE(65535, 6); gif.writeUInt16LE(65535, 8);
    expect(() => inspectImage(gif)).toThrow(/pixel limit/);
    const webp = Buffer.alloc(30);
    webp.write("RIFF"); webp.writeUInt32LE(22, 4); webp.write("WEBPVP8X", 8);
    webp.writeUInt32LE(10, 16); webp.writeUIntLE(65535, 24, 3); webp.writeUIntLE(65535, 27, 3);
    expect(() => inspectImage(webp)).toThrow(/pixel limit/);
  });

  it("rejects large files, malformed headers, unsupported content, and truncated chunks", () => {
    for (const bytes of [Buffer.alloc(0), Buffer.from("not an image"), Buffer.from("<svg/>"),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1]), Buffer.from("GIF89a0000000")]) {
      expect(() => inspectImage(bytes)).toThrow();
    }
    expect(() => inspectImage(Buffer.alloc(LIMITS.fileBytes + 1))).toThrow(/file limit/);
    const webp = encoded("webp");
    webp.writeUInt32LE(0xffffffff, 16);
    expect(() => inspectImage(webp)).toThrow(/chunk/);
  });

  it("rejects animated WebP explicitly", () => {
    const bytes = Buffer.alloc(30);
    bytes.write("RIFF"); bytes.writeUInt32LE(22, 4); bytes.write("WEBPVP8X", 8);
    bytes.writeUInt32LE(10, 16); bytes[20] = 2;
    expect(() => inspectImage(bytes)).toThrow(/Animated WebP/);
  });
});
