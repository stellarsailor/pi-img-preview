import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chmod, mkdtemp, readFile, rm, symlink, truncate, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { LIMITS } from "../src/config.js";
import { createImageLoader, isRaster } from "../src/image.js";
import { animatedGif, encoded, raster } from "./helpers.js";

let directory: string;
let loader: ReturnType<typeof createImageLoader>;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "pi-img-preview-test-"));
  loader = createImageLoader([10, 20, 30]);
});
afterEach(async () => {
  await loader.dispose();
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

async function save(name: string, bytes = encoded()): Promise<string> {
  const path = join(directory, name);
  await writeFile(path, bytes);
  return path;
}

describe("bounded local image loader", () => {
  it.each(["png", "jpeg", "webp", "gif"] as const)("decodes %s by content, not filename extension", async (format) => {
    const path = await save("misleading.txt", format === "gif" ? animatedGif() : encoded(format));
    const image = await loader.load(path);
    expect(isRaster(image)).toBe(true);
    expect(image?.width).toBe(format === "gif" ? 1 : 2);
  });

  it("uses only the first GIF frame", async () => {
    const image = await loader.load(await save("animation.gif", animatedGif()));
    expect([...image!.pixels]).toEqual([255, 0, 0, 255]);
  });

  it.each(["png", "jpeg"] as const)("resizes large %s images with aspect ratio preserved and never overwrites the source", async (format) => {
    const source = encoded(format, raster(1200, 600));
    const path = await save(`wide image.${format}`, source);
    const image = await loader.load(path);
    // Decoded at up to LIMITS.sourceEdge; the widget does the terminal-sized resampling.
    expect([image?.width, image?.height]).toEqual([1024, 512]);
    expect(await readFile(path)).toEqual(source);
    const tiny = await loader.load(await save("tiny.png", encoded("png", raster(1, 1))));
    expect([tiny?.width, tiny?.height]).toEqual([1, 1]);
  });

  it("composites transparency before resampling", async () => {
    const transparent = await loader.load(await save("transparent.png", encoded("png", raster(1, 1, [255, 0, 255, 0]))));
    expect([...transparent!.pixels]).toEqual([10, 20, 30, 255]);
    const partial = await loader.load(await save("partial.png", encoded("png", raster(1, 1, [255, 0, 0, 128]))));
    expect([...partial!.pixels]).toEqual([133, 10, 15, 255]);
  });

  it("caches both successful and failed decodes by file metadata", async () => {
    const terminate = vi.spyOn(Worker.prototype, "terminate");
    const path = await save("cached.png");
    const first = await loader.load(path);
    expect(await loader.load(path)).toBe(first);
    expect(terminate).toHaveBeenCalledTimes(1);
    const invalid = await save("invalid.png", Buffer.from("corrupt image"));
    expect(await loader.load(invalid)).toBeUndefined();
    expect(await loader.load(invalid)).toBeUndefined();
    expect(terminate).toHaveBeenCalledTimes(2);
    await writeFile(path, encoded("png", raster(2, 2, [0, 0, 255, 255])));
    const future = new Date(Date.now() + 2000);
    await utimes(path, future, future);
    const changed = await loader.load(path);
    expect(changed).not.toBe(first);
    expect([...changed!.pixels.subarray(0, 4)]).toEqual([0, 0, 255, 255]);
    expect(terminate).toHaveBeenCalledTimes(3);
  });

  it("does not re-decode unchanged files when skipped paths exceed the raster cache", async () => {
    const terminate = vi.spyOn(Worker.prototype, "terminate");
    const corrupt = await Promise.all(Array.from({ length: LIMITS.cacheEntries + 1 },
      (_, i) => save(`invalid-${i}.png`, Buffer.from("not an image"))));
    const valid = await save("valid.png");
    for (let pass = 0; pass < 2; pass++) {
      for (const path of corrupt) expect(await loader.load(path)).toBeUndefined();
      expect(isRaster(await loader.load(valid))).toBe(true);
      expect(terminate).toHaveBeenCalledTimes(corrupt.length + 1);
    }
    await writeFile(corrupt[0]!, encoded());
    expect(isRaster(await loader.load(corrupt[0]!))).toBe(true);
    expect(terminate).toHaveBeenCalledTimes(corrupt.length + 2);
  });

  it("handles missing, empty, invalid, oversized, and non-regular files silently", async () => {
    const huge = await save("huge.png");
    await truncate(huge, LIMITS.fileBytes + 1);
    const pixels = encoded(); pixels.writeUInt32BE(LIMITS.pixels + 1, 16);
    const paths = [join(directory, "missing.png"), directory, huge,
      await save("empty.png", Buffer.alloc(0)), await save("invalid.png", Buffer.from("wrong content")),
      await save("huge-pixels.png", pixels), await save("truncated.png", encoded().subarray(0, 40))];
    for (const path of paths) expect(await loader.load(path)).toBeUndefined();
    expect(await loader.load("https://example.com/a.png")).toBeUndefined();
  });

  it.skipIf(process.getuid?.() === 0)("handles inaccessible files", async () => {
    const path = await save("inaccessible.png");
    await chmod(path, 0);
    try { expect(await loader.load(path)).toBeUndefined(); }
    finally { await chmod(path, 0o600); }
  });

  it("follows ordinary local symlinks, and detects a changed target", async () => {
    const target = await save("source.png");
    const path = join(directory, "link.png");
    await symlink(target, path);
    expect(isRaster(await loader.load(path))).toBe(true);
    await rm(target);
    expect(await loader.load(path)).toBeUndefined();
  });

  it("drops pending work and never starts a worker after disposal", async () => {
    const pending = loader.load(await save("pending.png"));
    await loader.dispose();
    expect(await pending).toBeUndefined();
    expect(await loader.load(join(directory, "pending.png"))).toBeUndefined();
    await loader.dispose();
  });
});

it("coalesces simultaneous loads of the same file version", async () => {
  const terminate = vi.spyOn(Worker.prototype, "terminate");
  const path = await save("concurrent.png");
  const images = await Promise.all(Array.from({ length: 4 }, () => loader.load(path)));
  expect(isRaster(images[0])).toBe(true);
  for (const image of images) expect(image).toBe(images[0]);
  expect(terminate).toHaveBeenCalledTimes(1);
  expect(await loader.load(path)).toBe(images[0]);
});
