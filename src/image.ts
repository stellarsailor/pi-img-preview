import { stat } from "node:fs/promises";
import type { Stats } from "node:fs";
import { isAbsolute } from "node:path";
import { Worker } from "node:worker_threads";
import { LIMITS, type RGB } from "./config.js";

export interface Raster {
  width: number;
  height: number;
  pixels: Uint8Array;
}

export function fileStamp(file: Stats): string {
  return [file.dev, file.ino, file.size, file.mtimeMs, file.ctimeMs].join(":");
}

export function isRaster(value: unknown): value is Raster {
  if (!value || typeof value !== "object") return false;
  const raster = value as Partial<Raster>;
  return Number.isSafeInteger(raster.width) && Number.isSafeInteger(raster.height) &&
    raster.width! > 0 && raster.width! <= LIMITS.sourceEdge && raster.height! > 0 && raster.height! <= LIMITS.sourceEdge &&
    raster.pixels instanceof Uint8Array && raster.pixels.length === raster.width! * raster.height! * 4;
}

function remember<T>(cache: Map<string, T>, path: string, value: T, limit: number): void {
  cache.delete(path);
  cache.set(path, value);
  if (cache.size > limit) cache.delete(cache.keys().next().value!);
}

export function createImageLoader(background: RGB) {
  const rasters = new Map<string, { stamp: string; image: Raster }>();
  // Skips are cheap to keep and must not evict a draft's decoded images.
  const skips = new Map<string, string>();
  const workers = new Set<Worker>();
  const pending = new Map<string, Promise<Raster | undefined>>();
  let disposed = false;

  function forget(path: string): void {
    rasters.delete(path);
    skips.delete(path);
  }

  async function decode(path: string, stamp: string): Promise<Raster | undefined> {
    const worker = new Worker(new URL("./image-worker.js", import.meta.url), {
      // /reload can retain parent modules while workers load freshly rebuilt files.
      workerData: { path, stamp, background, edge: LIMITS.sourceEdge },
      // --input-type applies to eval/stdin, not a worker file; retain all other Node flags.
      execArgv: process.execArgv.filter((arg, i, args) =>
        !arg.startsWith("--input-type=") && arg !== "--input-type" && args[i - 1] !== "--input-type"),
      stdout: true,
      stderr: true,
    });
    // Decoder diagnostics must never write into Pi's terminal UI.
    worker.stdout.resume();
    worker.stderr.resume();
    workers.add(worker);
    try {
      return await new Promise<Raster | undefined>((resolve) => {
        const timeout = setTimeout(() => resolve(undefined), LIMITS.decodeMs);
        const finish = (image?: Raster) => { clearTimeout(timeout); resolve(image); };
        worker.once("message", (value: unknown) => finish(isRaster(value) ? value : undefined));
        worker.once("error", () => finish());
        worker.once("exit", () => finish());
      });
    } finally {
      await worker.terminate().catch(() => undefined);
      workers.delete(worker);
    }
  }

  return {
    async load(path: string): Promise<Raster | undefined> {
      if (disposed || !isAbsolute(path) || path.includes("\0")) return undefined;
      try {
        const file = await stat(path);
        if (disposed || !file.isFile() || file.size < 1 || file.size > LIMITS.fileBytes) {
          forget(path);
          return undefined;
        }
        const stamp = fileStamp(file);
        const cached = rasters.get(path);
        if (cached?.stamp === stamp) {
          remember(rasters, path, cached, LIMITS.cacheEntries);
          return cached.image;
        }
        if (skips.get(path) === stamp) {
          remember(skips, path, stamp, LIMITS.candidates);
          return undefined;
        }
        // Requests for the same file version share one worker and cache write.
        const key = path + "\0" + stamp;
        const existing = pending.get(key);
        if (existing) return await existing;
        forget(path);
        const work = (async () => {
          const image = await decode(path, stamp);
          if (disposed) return undefined;
          // A path can be replaced while the worker is decoding its open file.
          if (fileStamp(await stat(path)) !== stamp || disposed) return undefined;
          if (image) remember(rasters, path, { stamp, image }, LIMITS.cacheEntries);
          else remember(skips, path, stamp, LIMITS.candidates);
          return image;
        })();
        pending.set(key, work);
        try {
          return await work;
        } finally {
          pending.delete(key);
        }
      } catch {
        forget(path);
        return undefined;
      }
    },
    async dispose(): Promise<void> {
      disposed = true;
      rasters.clear();
      skips.clear();
      pending.clear();
      await Promise.all([...workers].map((worker) => worker.terminate().catch(() => undefined)));
    },
  };
}
