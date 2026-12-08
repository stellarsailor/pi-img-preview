import type { EventEmitter } from "node:events";
import type { WorkerOptions } from "node:worker_threads";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createImageLoader } from "../src/image.js";
import { LIMITS } from "../src/config.js";
import { raster } from "./helpers.js";

interface FakeWorker extends EventEmitter {
  options: WorkerOptions;
  stdout: { resume(): void };
  stderr: { resume(): void };
  terminate(): Promise<number>;
}
const state = vi.hoisted(() => ({ workers: [] as FakeWorker[] }));
vi.mock("node:worker_threads", async () => {
  const { EventEmitter } = await import("node:events");
  return { Worker: class extends EventEmitter {
    stdout = { resume: vi.fn() };
    stderr = { resume: vi.fn() };
    terminate = vi.fn(async () => { this.emit("exit", 0); return 0; });
    constructor(_url: URL, readonly options: WorkerOptions) { super(); state.workers.push(this); }
  } };
});

let directory: string, path: string;
let loader: ReturnType<typeof createImageLoader>;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "pi-img-preview-worker-test-"));
  path = join(directory, "fixture.png");
  await writeFile(path, "fixture");
  state.workers = []; vi.useFakeTimers();
  loader = createImageLoader([0, 0, 0]);
});
afterEach(async () => {
  await loader.dispose(); vi.useRealTimers();
  await rm(directory, { recursive: true, force: true });
});
const started = () => vi.waitFor(() => expect(state.workers).toHaveLength(1));

describe("worker cancellation and metadata races", () => {
  it("removes eval-only input-type flags while preserving other Node flags", async () => {
    const original = process.execArgv;
    process.execArgv = [...original, "--input-type=module", "--input-type", "module", "--no-warnings"];
    try {
      const pending = loader.load(path); await started();
      expect(state.workers[0]!.options.execArgv).toEqual([...original, "--no-warnings"]);
      const image = raster(); state.workers[0]!.emit("message", image);
      expect(await pending).toBe(image);
    } finally { process.execArgv = original; }
  });

  it("terminates timed-out work and drains diagnostics away from Pi's terminal", async () => {
    const pending = loader.load(path); await started();
    const worker = state.workers[0]!;
    expect(worker.stdout.resume).toHaveBeenCalledOnce();
    expect(worker.stderr.resume).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(LIMITS.decodeMs);
    expect(await pending).toBeUndefined();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("terminates an active worker on shutdown and ignores its late result", async () => {
    const pending = loader.load(path); await started();
    await loader.dispose();
    state.workers[0]!.emit("message", raster());
    expect(await pending).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not cache a thumbnail if its path is overwritten during decoding", async () => {
    const pending = loader.load(path); await started();
    await writeFile(path, "replacement file with a different size");
    state.workers[0]!.emit("message", raster());
    expect(await pending).toBeUndefined();
    const next = loader.load(path);
    await vi.waitFor(() => expect(state.workers).toHaveLength(2));
    const image = raster(); state.workers[1]!.emit("message", image);
    expect(await next).toBe(image);
  });

  it("terminates an aborted worker without poisoning the skip cache", async () => {
    const controller = new AbortController();
    const pending = loader.load(path, controller.signal);
    await started();
    const worker = state.workers[0]!;
    controller.abort();
    expect(await pending).toBeUndefined();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);

    const retry = loader.load(path);
    await vi.waitFor(() => expect(state.workers).toHaveLength(2));
    const image = raster();
    state.workers[1]!.emit("message", image);
    expect(await retry).toBe(image);

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    expect(await loader.load(path, alreadyAborted.signal)).toBeUndefined();
    expect(state.workers).toHaveLength(2);
    expect(await loader.load(path)).toBe(image);
    expect(state.workers).toHaveLength(2);
  });

  it("handles worker errors and invalid responses without an unhandled rejection", async () => {
    const pending = loader.load(path); await started();
    state.workers[0]!.emit("error", new Error("decoder failed"));
    expect(await pending).toBeUndefined();
    await loader.dispose(); loader = createImageLoader([0, 0, 0]);
    const invalid = loader.load(path);
    await vi.waitFor(() => expect(state.workers).toHaveLength(2));
    state.workers[1]!.emit("message", { width: 9999999, height: 1, pixels: new Uint8Array(0) });
    expect(await invalid).toBeUndefined();
  });
});
