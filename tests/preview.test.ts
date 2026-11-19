import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS } from "../src/config.js";
import type { Raster } from "../src/image.js";
import { startPreview, type Preview } from "../src/preview.js";
import { raster } from "./helpers.js";

let text: string;
let controls: ReturnType<typeof startPreview>[];
const image = raster();
const other = raster(1, 1, [0, 0, 255, 255]);
const load = vi.fn<(path: string) => Promise<Preview | undefined>>();
const show = vi.fn<(items: readonly Preview[]) => void>();
const item = (path: string, image: Raster): Preview => ({ path: `/work/${path}`, image });
const tick = () => vi.advanceTimersByTimeAsync(LIMITS.pollMs);
const start = () => {
  const control = startPreview({ cwd: "/work", getText: () => text, load, show });
  controls.push(control);
  return control;
};

beforeEach(() => {
  vi.useFakeTimers(); text = ""; controls = [];
  show.mockReset(); load.mockReset(); load.mockImplementation(async (path) => ({ path, image }));
});
afterEach(() => {
  controls.forEach((control) => control.dispose());
  vi.useRealTimers();
});

describe("editor preview lifecycle", () => {
  it("does no filesystem work and no rendering when the editor has no paths", async () => {
    start(); text = "Ordinary typing";
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load).not.toHaveBeenCalled(); expect(show).not.toHaveBeenCalled();
  });

  it("adds, removes, and reorders previews without touching editor text", async () => {
    load.mockImplementation(async (path) => ({ path, image: path.endsWith("b.png") ? other : image }));
    start(); text = "a.png b.png"; await tick();
    expect(show).toHaveBeenLastCalledWith([item("a.png", image), item("b.png", other)]);
    text = "b.png a.png"; await tick();
    expect(show).toHaveBeenLastCalledWith([item("b.png", other), item("a.png", image)]);
    text = "b.png"; await tick();
    expect(show).toHaveBeenLastCalledWith([item("b.png", other)]);
    text = ""; await tick();
    expect(show).toHaveBeenLastCalledWith([]);
    expect(text).toBe("");
  });

  it("checks metadata but does not rerender completed, unchanged thumbnails", async () => {
    text = "a.png"; start(); await tick();
    expect(show).toHaveBeenCalledTimes(1);
    text = "Explain a.png please"; await tick(); await tick();
    expect(show).toHaveBeenCalledTimes(1);
    expect(load.mock.calls.length).toBeGreaterThan(1);
    load.mockResolvedValue(item("a.png", other)); await tick();
    expect(show).toHaveBeenLastCalledWith([item("a.png", other)]);
    load.mockResolvedValue(undefined); await tick();
    expect(show).toHaveBeenLastCalledWith([]);
  });

  it("shows up to four valid images, allowing missing paths before valid ones", async () => {
    load.mockImplementation(async (path) => path.endsWith("missing.png") ? undefined : { path, image });
    text = "missing.png a.png b.png c.png d.png e.png"; start(); await tick();
    expect(show).toHaveBeenLastCalledWith(["a.png", "b.png", "c.png", "d.png"].map((path) => item(path, image)));
    expect(load.mock.calls.every(([path]) => !path.endsWith("e.png"))).toBe(true);
  });

  it("deduplicates resolved aliases without counting them against the image limit", async () => {
    load.mockImplementation(async (path) => ({ path: path.replace(/,$/, ""), image }));
    text = "a.png, a.png b.png c.png d.png e.png"; start(); await tick();
    expect(show).toHaveBeenLastCalledWith(["a.png", "b.png", "c.png", "d.png"].map((path) => item(path, image)));
    expect(load.mock.calls.every(([path]) => !path.endsWith("e.png"))).toBe(true);
  });

  it("clears on submission and does not resurrect the same submitted editor text", async () => {
    text = "a.png"; const control = start(); await tick();
    control.clear(); expect(show).toHaveBeenLastCalledWith([]);
    await tick(); await tick(); expect(show).toHaveBeenLastCalledWith([]);
    text = ""; await tick(); text = "a.png"; await tick();
    expect(show).toHaveBeenLastCalledWith([item("a.png", image)]);
  });

  it("ignores stale async results even when editing finishes between polling ticks", async () => {
    let resolve!: (preview: Preview) => void;
    load.mockReturnValueOnce(new Promise<Preview>((done) => { resolve = done; }));
    text = "a.png"; start();
    text = "b.png"; resolve(item("a.png", image));
    await vi.advanceTimersByTimeAsync(0);
    expect(show).not.toHaveBeenCalled();
    load.mockResolvedValue(item("b.png", other)); await tick();
    expect(show).toHaveBeenLastCalledWith([item("b.png", other)]);
  });

  it("does not overlap polling jobs and ignores results after submission or shutdown", async () => {
    let resolve!: (preview: Preview) => void;
    load.mockReturnValue(new Promise<Preview>((done) => { resolve = done; }));
    text = "a.png"; const control = start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(1);
    control.clear(); control.dispose(); control.dispose();
    resolve(item("a.png", image)); await vi.advanceTimersByTimeAsync(3000);
    expect(show).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("removes visible widgets on shutdown and handles loader failures", async () => {
    text = "a.png"; const control = start(); await tick();
    expect(show).toHaveBeenLastCalledWith([item("a.png", image)]);
    control.dispose(); expect(show).toHaveBeenLastCalledWith([]);
    text = "b.png"; load.mockRejectedValue(new Error("permission denied"));
    start(); await tick(); expect(show).toHaveBeenLastCalledWith([]);
  });
});
