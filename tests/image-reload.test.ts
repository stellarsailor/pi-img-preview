import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { encoded, raster } from "./helpers.js";

it("keeps a cached parent's smaller bounds when its worker loads a newer build", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pi-img-preview-reload-test-"));
  // Only the parent sees the old cap; the real built worker sees today's config.
  vi.resetModules();
  vi.doMock("../src/config.js", async (importOriginal) => {
    const config = await importOriginal<typeof import("../src/config.js")>();
    return { ...config, LIMITS: { ...config.LIMITS, sourceEdge: 512 } };
  });
  let loader: ReturnType<typeof import("../src/image.js").createImageLoader> | undefined;
  try {
    const { createImageLoader, isRaster } = await import("../src/image.js");
    loader = createImageLoader([30, 30, 30]);
    for (const [width, height, expected] of [[1200, 600, [512, 256]], [600, 1200, [256, 512]]] as const) {
      const path = join(directory, `${width}.png`);
      await writeFile(path, encoded("png", raster(width, height)));
      const image = await loader.load(path);
      expect(isRaster(image)).toBe(true);
      expect([image?.width, image?.height]).toEqual(expected);
    }
  } finally {
    await loader?.dispose();
    vi.doUnmock("../src/config.js");
    vi.resetModules();
    await rm(directory, { recursive: true, force: true });
  }
});
