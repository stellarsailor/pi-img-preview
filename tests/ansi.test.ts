import { describe, expect, it } from "vitest";
import { compositePixel, fitDimensions, renderHalfBlocks, rgbTo256 } from "../src/ansi.js";
import { raster, stripAnsi } from "./helpers.js";

const background = [10, 20, 30] as const;

describe("half-block renderer", () => {
  it("puts the upper pixel in foreground and the lower in background, resetting every line", () => {
    const image = { width: 1, height: 2, pixels: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]) };
    expect(renderHalfBlocks(image, "truecolor", background, 24, 10)).toEqual([
      "\x1b[0m\x1b[38;2;255;0;0;48;2;0;0;255m▀\x1b[0m",
    ]);
    expect(renderHalfBlocks(image, "256", background, 24, 10)).toEqual([
      "\x1b[0m\x1b[38;5;196;48;5;21m▀\x1b[0m",
    ]);
  });

  it("fills an odd final lower pixel with the configured background", () => {
    const lines = renderHalfBlocks(raster(1, 3), "truecolor", background, 24, 10);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("48;2;10;20;30");
    expect(lines.every((line) => line.startsWith("\x1b[0m") && line.endsWith("\x1b[0m"))).toBe(true);
  });

  it("composites transparent and partially transparent pixels", () => {
    expect(compositePixel(new Uint8Array([255, 0, 0, 0]), 0, background)).toEqual(background);
    expect(compositePixel(new Uint8Array([255, 0, 0, 128]), 0, [0, 0, 0])).toEqual([128, 0, 0]);
    expect(renderHalfBlocks(raster(1, 2, [200, 80, 10, 0]), "truecolor", background, 24, 10)[0])
      .toContain("38;2;10;20;30;48;2;10;20;30");
  });

  it("rejects invalid rasters and dimensions", () => {
    expect(() => renderHalfBlocks({ width: 2, height: 2, pixels: new Uint8Array(1) }, "256", background, 24, 10)).toThrow();
    for (const value of [0, -1, NaN, Infinity, 1.5]) expect(() => fitDimensions(value, 2, 24, 10)).toThrow();
  });

  it("finds the nearest fixed xterm cube or gray color", () => {
    expect(rgbTo256([0, 0, 0])).toBe(16);
    expect(rgbTo256([255, 255, 255])).toBe(231);
    expect(rgbTo256([255, 0, 0])).toBe(196);
    expect(rgbTo256([95, 135, 175])).toBe(67);
    expect(rgbTo256([128, 128, 128])).toBe(244);
    expect(rgbTo256([8, 8, 8])).toBe(232);
  });

  it("preserves approximate cell geometry and never upsamples a small source", () => {
    expect(fitDimensions(1200, 600, 24, 10)).toEqual({ width: 24, height: 12 });
    expect(fitDimensions(600, 1200, 24, 10)).toEqual({ width: 10, height: 20 });
    expect(fitDimensions(1000, 1000, 24, 10)).toEqual({ width: 20, height: 20 });
    expect(fitDimensions(2, 3, 24, 10)).toEqual({ width: 2, height: 3 });
    expect(fitDimensions(1, 1, 24, 10)).toEqual({ width: 1, height: 1 });
    for (const [width, height] of [[1234, 987], [900, 1600], [1920, 1080]]) {
      const result = fitDimensions(width!, height!, 24, 10);
      const scale = Math.min(24 / width!, 20 / height!);
      expect(Math.abs(result.width - width! * scale)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(result.height - height! * scale)).toBeLessThanOrEqual(0.5);
    }
  });

  it("fits the full terminal width and height when the box is large", () => {
    const lines = renderHalfBlocks(raster(400, 300), "256", background, 200, 60);
    expect(lines.length).toBeLessThanOrEqual(60);
    expect(stripAnsi(lines[0]!).length).toBeLessThanOrEqual(200);
    // The width limit binds first for a wide image in a wide terminal.
    expect(stripAnsi(renderHalfBlocks(raster(400, 100), "256", background, 200, 60)[0]!).length).toBe(200);
    // The height limit binds once the box is a tall letterbox.
    expect(renderHalfBlocks(raster(400, 300), "256", background, 200, 10)).toHaveLength(10);
  });

  it("preserves thin 1px bright features when downsampling via box area averaging", () => {
    // 8x8 black raster with a 1px white vertical line at x = 0, rendered into 2x1 cells (2x2 pixels).
    const vertical = raster(8, 8, [0, 0, 0, 255]);
    for (let y = 0; y < 8; y++) {
      const offset = y * 8 * 4;
      vertical.pixels[offset] = 255;
      vertical.pixels[offset + 1] = 255;
      vertical.pixels[offset + 2] = 255;
    }
    expect(renderHalfBlocks(vertical, "truecolor", [0, 0, 0], 2, 1)).toEqual([
      "\x1b[0m\x1b[38;2;64;64;64;48;2;64;64;64m▀\x1b[38;2;0;0;0;48;2;0;0;0m▀\x1b[0m",
    ]);

    // 8x8 black raster with a 1px white horizontal line at y = 0, rendered into 2x1 cells (2x2 pixels).
    const horizontal = raster(8, 8, [0, 0, 0, 255]);
    for (let x = 0; x < 8; x++) {
      const offset = x * 4;
      horizontal.pixels[offset] = 255;
      horizontal.pixels[offset + 1] = 255;
      horizontal.pixels[offset + 2] = 255;
    }
    expect(renderHalfBlocks(horizontal, "truecolor", [0, 0, 0], 2, 1)).toEqual([
      "\x1b[0m\x1b[38;2;64;64;64;48;2;0;0;0m▀▀\x1b[0m",
    ]);
  });

  it("weights fractional source overlaps and alpha-composites against background when downsampling", () => {
    const strip = {
      width: 3,
      height: 1,
      pixels: new Uint8Array([
        255, 0, 0, 255,
        0, 255, 0, 255,
        0, 0, 255, 255,
      ]),
    };
    expect(renderHalfBlocks(strip, "truecolor", [0, 0, 0], 2, 1)).toEqual([
      "\x1b[0m\x1b[38;2;170;85;0;48;2;0;0;0m▀\x1b[38;2;0;85;170;48;2;0;0;0m▀\x1b[0m",
    ]);

    const transparent = {
      width: 2,
      height: 2,
      pixels: new Uint8Array([
        255, 255, 255, 255,
        255, 0, 0, 0,
        255, 0, 0, 0,
        255, 0, 0, 0,
      ]),
    };
    expect(renderHalfBlocks(transparent, "truecolor", [0, 0, 100], 1, 1)).toEqual([
      "\x1b[0m\x1b[38;2;64;64;139;48;2;0;0;100m▀\x1b[0m",
    ]);
  });
});
