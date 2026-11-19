import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PhotonImage } from "@silvia-odwyer/photon-node";
import { readConfig } from "../src/config.js";
import { createImageLoader, isRaster } from "../src/image.js";
import type { Preview } from "../src/preview.js";
import { createPreviewWidget } from "../src/widget.js";

const directory = resolve(".demo");
await mkdir(directory, { recursive: true });
const paths: string[] = [];
for (const [name, width, height, transparent] of [
  ["landscape.png", 128, 64, false],
  ["portrait.png", 64, 128, false],
  ["with spaces.png", 96, 96, true],
  ["tiny.png", 4, 4, false],
] as const) {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    pixels[offset] = Math.round(x / (width - 1) * 255);
    pixels[offset + 1] = Math.round(y / (height - 1) * 255);
    pixels[offset + 2] = 255 - pixels[offset]!;
    pixels[offset + 3] = transparent ? Math.round(x / (width - 1) * 255) : 255;
  }
  const image = new PhotonImage(pixels, width, height);
  const path = resolve(directory, name);
  try {
    // Existing fixtures, like original images, are never overwritten.
    await writeFile(path, image.get_bytes(), { flag: "wx" }).catch((error: unknown) => {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
    });
  } finally { image.free(); }
  paths.push(path);
}
const config = readConfig();
const loader = createImageLoader(config.background);
try {
  const items: Preview[] = [];
  for (const path of paths) {
    const image = await loader.load(path);
    assert(isRaster(image), `Cannot decode demo fixture: ${path}`);
    items.push({ path, image });
  }
  const width = process.stdout.columns || 80;
  const widget = createPreviewWidget({
    mode: config.colorMode,
    background: config.background,
    rows: () => process.stdout.rows || 40,
    requestRender: () => {},
  });
  widget.update(items);
  widget.cycle();
  const lines = widget.render(width);
  assert(lines.every((line) => line.replace(/\x1b\[[\d;]*m/g, "").length <= width));
  console.log(`pi-img-preview renderer demo (${config.colorMode}, not a Pi screenshot)\n`);
  if (config.enabled) console.log(lines.join("\n"));
  else console.log("Color previews disabled by NO_COLOR or TERM=dumb.");
  console.log("\nPaste these four lines into Pi to test the editor widget (do not submit yet):\n");
  console.log(paths.join("\n"));
} finally { await loader.dispose(); }
