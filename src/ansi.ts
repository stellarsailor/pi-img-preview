import type { ColorMode, RGB } from "./config.js";
import type { Raster } from "./image.js";

const RESET = "\x1b[0m";
const CUBE = [0, 95, 135, 175, 215, 255] as const;

/** Largest pixel size that fits the cell box: columns wide, rows tall (two pixels per row). */
export function fitDimensions(width: number, height: number, columns: number,
  rows: number): { width: number; height: number } {
  if (![width, height, columns, rows].every((n) => Number.isSafeInteger(n) && n > 0)) {
    throw new Error("Image and terminal dimensions must be positive integers");
  }
  // A character is approximately twice as tall as it is wide: each half-block is square.
  const scale = Math.min(1, columns / width, (rows * 2) / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function nearestCubeIndex(value: number): number {
  return CUBE.reduce<number>((best, candidate, index) =>
    Math.abs(candidate - value) < Math.abs(CUBE[best]! - value) ? index : best, 0);
}

export function rgbTo256([r, g, b]: RGB): number {
  const ri = nearestCubeIndex(r), gi = nearestCubeIndex(g), bi = nearestCubeIndex(b);
  const cubeError = (CUBE[ri]! - r) ** 2 + (CUBE[gi]! - g) ** 2 + (CUBE[bi]! - b) ** 2;
  const gray = Math.max(0, Math.min(23, Math.round(((r + g + b) / 3 - 8) / 10)));
  const level = 8 + gray * 10;
  const grayError = (level - r) ** 2 + (level - g) ** 2 + (level - b) ** 2;
  // Avoid indices 0-15: users can redefine their terminal's system palette.
  return grayError < cubeError ? 232 + gray : 16 + 36 * ri + 6 * gi + bi;
}

export function compositePixel(pixels: Uint8Array, offset: number, background: RGB): RGB {
  const alpha = pixels[offset + 3]! / 255;
  return [
    Math.round(pixels[offset]! * alpha + background[0] * (1 - alpha)),
    Math.round(pixels[offset + 1]! * alpha + background[1] * (1 - alpha)),
    Math.round(pixels[offset + 2]! * alpha + background[2] * (1 - alpha)),
  ];
}

function color(color: RGB, foreground: boolean, mode: ColorMode): string {
  const channel = foreground ? 38 : 48;
  return mode === "truecolor" ? `${channel};2;${color.join(";")}` : `${channel};5;${rgbTo256(color)}`;
}

export function renderHalfBlocks(image: Raster, mode: ColorMode, background: RGB,
  columns: number, rows: number): string[] {
  const size = fitDimensions(image.width, image.height, columns, rows);
  if (image.pixels.length !== image.width * image.height * 4) throw new Error("Invalid RGBA raster");
  const pixel = (x: number, y: number): RGB => {
    if (y >= size.height) return background;
    const sx = Math.min(image.width - 1, Math.floor((x + 0.5) * image.width / size.width));
    const sy = Math.min(image.height - 1, Math.floor((y + 0.5) * image.height / size.height));
    return compositePixel(image.pixels, (sy * image.width + sx) * 4, background);
  };
  const lines: string[] = [];
  for (let y = 0; y < size.height; y += 2) {
    let line = RESET;
    let previous = "";
    for (let x = 0; x < size.width; x++) {
      const colors = `${color(pixel(x, y), true, mode)};${color(pixel(x, y + 1), false, mode)}`;
      if (colors !== previous) line += `\x1b[${colors}m`;
      line += "▀";
      previous = colors;
    }
    lines.push(line + RESET);
  }
  return lines;
}
