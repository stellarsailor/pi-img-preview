import { describe, expect, it } from "vitest";
import { inspectImage, orientRgba } from "../src/metadata.js";
import { encoded, raster } from "./helpers.js";

function app1Segment(payload: Buffer): Buffer {
  const header = Buffer.alloc(4);
  header[0] = 0xff;
  header[1] = 0xe1;
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

function exifApp1(
  orientation: number,
  options: {
    endian?: "II" | "MM";
    ifdOffset?: number;
    extraTagBefore?: boolean;
    type?: number;
    count?: number;
  } = {},
): Buffer {
  const { endian = "MM", ifdOffset = 8, extraTagBefore = false, type = 3, count = 1 } = options;
  const le = endian === "II";
  const writeU16 = (buf: Buffer, val: number, off: number) => le ? buf.writeUInt16LE(val, off) : buf.writeUInt16BE(val, off);
  const writeU32 = (buf: Buffer, val: number, off: number) => le ? buf.writeUInt32LE(val, off) : buf.writeUInt32BE(val, off);

  const entries = extraTagBefore ? 2 : 1;
  const tiff = Buffer.alloc(ifdOffset + 2 + entries * 12 + 4);
  tiff.write(endian, 0, "ascii");
  writeU16(tiff, 0x002a, 2);
  writeU32(tiff, ifdOffset, 4);
  writeU16(tiff, entries, ifdOffset);

  let pos = ifdOffset + 2;
  if (extraTagBefore) {
    // Dummy Make tag (0x010f) before Orientation to verify IFD scanning.
    writeU16(tiff, 0x010f, pos);
    writeU16(tiff, 2, pos + 2);
    writeU32(tiff, 4, pos + 4);
    tiff.write("CAM\0", pos + 8, "ascii");
    pos += 12;
  }
  writeU16(tiff, 0x0112, pos);
  writeU16(tiff, type, pos + 2);
  writeU32(tiff, count, pos + 4);
  writeU16(tiff, orientation, pos + 8);

  return app1Segment(Buffer.concat([Buffer.from("Exif\0\0", "ascii"), tiff]));
}

function injectAfterSoi(jpeg: Buffer, ...segments: Buffer[]): Buffer {
  return Buffer.concat([jpeg.subarray(0, 2), ...segments, jpeg.subarray(2)]);
}

function injectAfterSof(jpeg: Buffer, ...segments: Buffer[]): Buffer {
  const sof = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
  expect(sof).toBeGreaterThan(0);
  const sofEnd = sof + 2 + jpeg.readUInt16BE(sof + 2);
  return Buffer.concat([jpeg.subarray(0, sofEnd), ...segments, jpeg.subarray(sofEnd)]);
}

describe("JPEG EXIF orientation parsing", () => {
  const baseJpeg = encoded("jpeg", raster(8, 6));

  it.each(["II", "MM"] as const)("reads EXIF orientations 1..8 in %s byte order", (endian) => {
    const info1 = inspectImage(injectAfterSoi(baseJpeg, exifApp1(1, { endian })));
    expect(info1).toEqual({ format: "jpeg", width: 8, height: 6 });
    expect("orientation" in info1).toBe(false);

    for (const orientation of [2, 3, 4, 5, 6, 7, 8] as const) {
      const jpeg = injectAfterSoi(baseJpeg, exifApp1(orientation, { endian, extraTagBefore: true, ifdOffset: 16 }));
      expect(inspectImage(jpeg)).toEqual({ format: "jpeg", width: 8, height: 6, orientation });
    }
  });

  it("skips XMP APP1 segments before EXIF APP1", () => {
    const xmp = app1Segment(Buffer.from("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>", "ascii"));
    const jpeg = injectAfterSoi(baseJpeg, xmp, exifApp1(6, { endian: "II" }));
    expect(inspectImage(jpeg)).toEqual({ format: "jpeg", width: 8, height: 6, orientation: 6 });
  });

  it("reads EXIF APP1 appearing after SOF0 and before SOS", () => {
    const jpeg = injectAfterSof(baseJpeg, exifApp1(8, { endian: "MM" }));
    expect(inspectImage(jpeg)).toEqual({ format: "jpeg", width: 8, height: 6, orientation: 8 });
  });

  it("keeps the first valid EXIF orientation even when it is 1", () => {
    const jpeg = injectAfterSoi(baseJpeg, exifApp1(1, { endian: "II" }), exifApp1(6, { endian: "II" }));
    expect(inspectImage(jpeg)).toEqual({ format: "jpeg", width: 8, height: 6 });
  });

  it("ignores malformed, truncated, or non-EXIF APP1 segments without throwing", () => {
    const xmpOnly = app1Segment(Buffer.from("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>", "ascii"));
    const shortExif = app1Segment(Buffer.from("Exif\0\0II", "ascii"));
    const badByteOrder = app1Segment(Buffer.from([0x45, 0x78, 0x69, 0x66, 0, 0, 0x58, 0x58, 0, 0x2a, 0, 0, 0, 8]));
    const badMagic = app1Segment(Buffer.from([0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2b, 0, 0, 0, 8]));
    const smallIfdOffset = app1Segment(Buffer.from([0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 4]));
    const hugeIfdOffset = app1Segment(Buffer.from([0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 1, 0, 0]));
    const truncatedIfd = app1Segment(Buffer.from([
      0x45, 0x78, 0x69, 0x66, 0, 0,
      0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
      0x00, 0x64, // claims 100 entries, only 4 bytes follow
      0x01, 0x12, 0x00, 0x03,
    ]));
    const wrongType = exifApp1(6, { type: 4 });
    const wrongCount = exifApp1(6, { count: 2 });
    const valueZero = exifApp1(0);
    const valueNine = exifApp1(9);

    for (const seg of [
      xmpOnly,
      shortExif,
      badByteOrder,
      badMagic,
      smallIfdOffset,
      hugeIfdOffset,
      truncatedIfd,
      wrongType,
      wrongCount,
      valueZero,
      valueNine,
    ]) {
      expect(inspectImage(injectAfterSoi(baseJpeg, seg))).toEqual({ format: "jpeg", width: 8, height: 6 });
    }
  });
});

describe("orientRgba", () => {
  // Asymmetric 3x2 grid with 6 distinct RGBA pixels:
  //   A B C
  //   D E F
  const px = {
    A: [10, 11, 12, 251],
    B: [20, 21, 22, 252],
    C: [30, 31, 32, 253],
    D: [40, 41, 42, 254],
    E: [50, 51, 52, 255],
    F: [60, 61, 62, 250],
  } as const;
  type PixelName = keyof typeof px;

  const pack = (names: PixelName[]) => Uint8Array.from(names.flatMap((name) => [...px[name]]));
  const src = pack(["A", "B", "C", "D", "E", "F"]);

  const cases: Array<[number | undefined, number, number, PixelName[]]> = [
    [undefined, 3, 2, ["A", "B", "C", "D", "E", "F"]],
    [1, 3, 2, ["A", "B", "C", "D", "E", "F"]],
    [2, 3, 2, ["C", "B", "A", "F", "E", "D"]],
    [3, 3, 2, ["F", "E", "D", "C", "B", "A"]],
    [4, 3, 2, ["D", "E", "F", "A", "B", "C"]],
    [5, 2, 3, ["A", "D", "B", "E", "C", "F"]],
    [6, 2, 3, ["D", "A", "E", "B", "F", "C"]],
    [7, 2, 3, ["F", "C", "E", "B", "D", "A"]],
    [8, 2, 3, ["C", "F", "B", "E", "A", "D"]],
  ];

  it.each(cases)("transforms a 3x2 grid accurately for orientation %s", (orientation, width, height, expected) => {
    const before = Uint8Array.from(src);
    const out = orientRgba(src, 3, 2, orientation);
    expect(out.width).toBe(width);
    expect(out.height).toBe(height);
    expect(out.pixels).toEqual(pack(expected));
    expect(src).toEqual(before);
    if (orientation !== undefined && orientation >= 2) {
      expect(out.pixels.byteOffset).toBe(0);
      expect(out.pixels.byteLength).toBe(out.pixels.buffer.byteLength);
    }
  });

  it("treats out-of-range or non-integer orientation values as identity", () => {
    for (const bad of [0, -1, 9, 2.5, Number.NaN]) {
      const out = orientRgba(src, 3, 2, bad);
      expect(out).toEqual({ width: 3, height: 2, pixels: src });
    }
  });

  it("satisfies dihedral group inverse identities", () => {
    // 6 (90 CW) and 8 (270 CW) are inverses.
    const r6 = orientRgba(src, 3, 2, 6);
    const r6Then8 = orientRgba(r6.pixels, r6.width, r6.height, 8);
    expect(r6Then8).toEqual({ width: 3, height: 2, pixels: src });

    // Four 90 CW rotations return to identity.
    let cur = { width: 3, height: 2, pixels: src };
    for (let i = 0; i < 4; i++) cur = orientRgba(cur.pixels, cur.width, cur.height, 6);
    expect(cur).toEqual({ width: 3, height: 2, pixels: src });

    // Orientations 2, 3, 4, 5, 7 are self-inverse involutions.
    for (const orientation of [2, 3, 4, 5, 7] as const) {
      const once = orientRgba(src, 3, 2, orientation);
      const twice = orientRgba(once.pixels, once.width, once.height, orientation);
      expect(twice).toEqual({ width: 3, height: 2, pixels: src });
    }
  });
});

describe("worker end-to-end JPEG EXIF decoding", () => {
  it("rotates a portrait-tagged JPEG inside the worker and returns oriented dimensions", async () => {
    const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { createImageLoader } = await import("../src/image.js");

    const dir = await mkdtemp(join(tmpdir(), "pi-img-exif-"));
    const loader = createImageLoader([0, 0, 0]);
    try {
      // 4x2 source: left half pure red, right half pure blue.
      // After EXIF orientation 6 (90 CW), output is 2x4: top half red, bottom half blue.
      const pixels = new Uint8Array(4 * 2 * 4);
      for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 4; x++) {
          const off = (y * 4 + x) * 4;
          pixels[off] = x < 2 ? 255 : 0;
          pixels[off + 1] = 0;
          pixels[off + 2] = x < 2 ? 0 : 255;
          pixels[off + 3] = 255;
        }
      }
      const rawJpeg = encoded("jpeg", { width: 4, height: 2, pixels });
      const orientedJpeg = injectAfterSoi(rawJpeg, exifApp1(6));
      const file = join(dir, "portrait.jpg");
      await writeFile(file, orientedJpeg);

      const out = await loader.load(file);
      expect(out?.width).toBe(2);
      expect(out?.height).toBe(4);
      // Top pixel (0, 0) is red-dominant; bottom pixel (0, 3) is blue-dominant.
      expect(out!.pixels[0]!).toBeGreaterThan(200);
      expect(out!.pixels[2]!).toBeLessThan(50);
      const bottom = (3 * 2 + 0) * 4;
      expect(out!.pixels[bottom]!).toBeLessThan(50);
      expect(out!.pixels[bottom + 2]!).toBeGreaterThan(200);
    } finally {
      await loader.dispose();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
