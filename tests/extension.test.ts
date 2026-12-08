import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { visibleWidth, type Component, type TUI } from "@earendil-works/pi-tui";
import imagePreview from "../index.js";
import { resolvePreviewPath } from "../src/finder.js";
import { createImageLoader } from "../src/image.js";
import type { PreviewWidget } from "../src/widget.js";
import { LIMITS } from "../src/config.js";
import { raster, stripAnsi } from "./helpers.js";

vi.mock("../src/image.js", () => ({
  createImageLoader: vi.fn(() => ({
    load: vi.fn(async (_path: string, _signal?: AbortSignal) => ({ width: 1, height: 1, pixels: new Uint8Array([255, 0, 0, 255]) })),
    dispose: vi.fn(async () => undefined),
  })),
}));

vi.mock("../src/finder.js", () => ({
  resolvePreviewPath: vi.fn(async (path: string) => path),
}));

type Handler = (event: Record<string, unknown>, ctx: ExtensionContext) => unknown;
let handlers: Map<string, Handler>;
let commands: Map<string, (args: string, ctx: ExtensionContext) => Promise<void>>;
let shortcuts: Map<string, (ctx: ExtensionContext) => void | Promise<void>>;
let text: string;
const setWidget = vi.fn();
const notify = vi.fn();
let ctx: ExtensionContext;

beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  vi.stubEnv("NO_COLOR", undefined); vi.stubEnv("TERM", "xterm-256color");
  vi.stubEnv("PI_IMG_PREVIEW_COLOR", "truecolor"); vi.stubEnv("PI_IMG_PREVIEW_BACKGROUND", "#1e1e1e");
  text = ""; handlers = new Map(); commands = new Map(); shortcuts = new Map();
  ctx = { mode: "tui", cwd: "/work", ui: { getEditorText: () => text, setWidget, notify } } as unknown as ExtensionContext;
  const pi = {
    on: (event: string, handler: Handler) => { handlers.set(event, handler); },
    registerCommand: (name: string, command: { handler: (args: string, ctx: ExtensionContext) => Promise<void> }) => { commands.set(name, command.handler); },
    registerShortcut: (key: string, shortcut: { handler: (ctx: ExtensionContext) => void | Promise<void> }) => { shortcuts.set(key, shortcut.handler); },
  } as unknown as ExtensionAPI;
  imagePreview(pi);
});
afterEach(async () => {
  await handlers.get("session_shutdown")!({}, ctx);
  vi.useRealTimers(); vi.unstubAllEnvs();
});

describe("Pi extension contracts", () => {
  it("starts only in interactive TUI sessions, never in RPC, print, or JSON mode", async () => {
    for (const mode of ["rpc", "print", "json"] as const) {
      await handlers.get("session_start")!({}, { ...ctx, mode });
      expect(vi.getTimerCount()).toBe(0);
    }
    expect(createImageLoader).not.toHaveBeenCalled();
    expect(setWidget).not.toHaveBeenCalled();
  });

  it("uses an aboveEditor widget that respects resizing", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "/tmp/pi-clipboard-test.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    expect(setWidget).toHaveBeenCalledWith("pi-img-preview", expect.any(Function), { placement: "aboveEditor" });
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    const widget = factory({ terminal: { rows: 40 }, requestRender: () => {} } as unknown as TUI);
    for (const width of [80, 1, 0, 40]) {
      expect(widget.render(width).every((line) => visibleWidth(line) <= width)).toBe(true);
      widget.invalidate();
    }
    expect(text).toBe("/tmp/pi-clipboard-test.png");
    expect(widget.handleInput).toBeUndefined();
  });

  it("keeps one preview open at a time and closes it from the open label", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "/tmp/one.png /tmp/two.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    // Pi re-renders after every handled click, which is what refreshes the hit boxes.
    let rendered: Component | undefined;
    const requestRender = vi.fn(() => rendered?.render(80));
    const widget = factory({ terminal: { rows: 40 }, requestRender } as unknown as TUI);
    rendered = widget;

    const flat = (line: string) => stripAnsi(line).replace(/ +$/, "");
    const rows = () => widget.render(80).map(flat);
    // The label row is the last widget row, so it moves down while a preview is open.
    const click = (x: number) => widget.handleMouse!({ type: "click", button: "left", x, y: widget.render(80).length - 1 } as never);
    expect(rows()).toEqual(["▸ one.png  ▸ two.png"]);

    // Opening an image draws it full width above the same single label row.
    expect(click(0)).toEqual({ handled: true });
    expect(requestRender).toHaveBeenCalled();
    expect(rows()).toEqual(["▀", "▾ one.png  ▸ two.png"]);

    // Opening the other label closes the first one: never two open previews.
    expect(click(12)).toEqual({ handled: true });
    expect(rows()).toEqual(["▀", "▸ one.png  ▾ two.png"]);

    // The gap between labels is not a click target, and the open label closes its preview.
    expect(click(10)).toBeUndefined();
    expect(click(80)).toBeUndefined();
    expect(click(12)).toEqual({ handled: true });
    expect(rows()).toEqual(["▸ one.png  ▸ two.png"]);
    expect(click(9)).toBeUndefined();

    // Two labels on one row, and labels that fit take no arrows, so no column is a dead target.
    expect(widget.render(80)).toHaveLength(1);
    expect(rows()[0]).not.toMatch(/[←→]/);

    // Dropping the open path from the draft drops the preview with it.
    expect(click(0)).toEqual({ handled: true });
    text = "/tmp/one.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    expect(rows()).toEqual(["▀", "▾ one.png"]);
  });

  it.each(["café.png", "한글.png".normalize("NFD")])("clicks the second label after %s at its visible column", async (name) => {
    await handlers.get("session_start")!({}, ctx);
    text = `/tmp/${name} /tmp/second.png`;
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    const widget = factory({ terminal: { rows: 40 }, requestRender: () => {} } as unknown as TUI);
    const prefix = `▸ ${name}  `;
    const row = () => stripAnsi(widget.render(80).at(-1)!);
    expect(row()).toBe(`${prefix}▸ second.png`);
    expect(widget.handleMouse!({ type: "click", button: "left", x: visibleWidth(prefix), y: 0 } as never)).toEqual({ handled: true });
    expect(row()).toBe(`${prefix}▾ second.png`);
  });

  it("does not cut a label inside a grapheme when paging", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "/tmp/ab👩‍💻.png /tmp/second.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    const widget = factory({ terminal: { rows: 40 }, requestRender: () => {} } as unknown as TUI);
    expect(stripAnsi(widget.render(11)[0]!)).toBe("  ▸ ab👩‍💻. →");
    expect(stripAnsi(widget.render(10)[0]!)).toBe("  ▸ ab👩‍💻 →");
  });

  it("pages labels that do not fit instead of stacking a row per image", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "/tmp/one.png /tmp/two.png /tmp/three.png /tmp/four.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    const widget = factory({ terminal: { rows: 40 }, requestRender: () => {} } as unknown as TUI);
    const flat = (line: string) => stripAnsi(line).replace(/ +$/, "");
    const row = () => flat(widget.render(24).at(-1)!);
    const click = (x: number) => widget.handleMouse!({ type: "click", button: "left", x, y: widget.render(24).length - 1 } as never);

    // Four images, still one row. Two whole labels fit, the right edge says more follow, and the
    // blank left edge is inert.
    expect(widget.render(24)).toHaveLength(1);
    expect(row()).toBe("  ▸ one.png  ▸ two.png →");
    expect(click(0)).toBeUndefined();

    // → pages one label and brings the left arrow in.
    expect(click(23)).toEqual({ handled: true });
    expect(row()).toBe(`← ▸ two.png${" ".repeat(12)}→`);

    // Clicking the label opens it, clicking it again closes it.
    expect(click(2)).toEqual({ handled: true });
    expect(row()).toBe(`← ▾ two.png${" ".repeat(12)}→`);
    expect(click(2)).toEqual({ handled: true });
    expect(row()).toBe(`← ▸ two.png${" ".repeat(12)}→`);

    // Whole labels only: four.png needs a page of its own, so → stays live until it is on screen.
    expect(click(23)).toEqual({ handled: true });
    expect(row()).toBe(`← ▸ three.png${" ".repeat(10)}→`);
    expect(click(2)).toEqual({ handled: true });
    expect(row()).toBe(`← ▾ three.png${" ".repeat(10)}→`);
    expect(click(23)).toEqual({ handled: true });
    expect(row()).toBe("← ▸ four.png");
    expect(click(23)).toBeUndefined();

    // ← pages back and stays where the user left it, even with a preview open.
    expect(click(0)).toEqual({ handled: true });
    expect(click(0)).toEqual({ handled: true });
    expect(row()).toBe(`← ▸ two.png${" ".repeat(12)}→`);

    // F8 reveals the label it opened.
    (widget as unknown as PreviewWidget).cycle();
    expect(row()).toBe("← ▾ four.png");

    // One label only, and a width too narrow for any label, must not fake an arrow.
    text = "/tmp/one.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    expect(row()).toBe("▸ one.png");
    expect(flat(widget.render(3).at(-1)!)).toBe("");
    expect(widget.handleMouse!({ type: "click", button: "left", x: 1, y: 0 } as never)).toBeUndefined();
  });

  it("keeps a paged label visible while earlier images are added to the draft", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "/tmp/one.png /tmp/two.png /tmp/three.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    const widget = factory({ terminal: { rows: 40 }, requestRender: () => {} } as unknown as TUI);
    const row = () => stripAnsi(widget.render(15).at(-1)!);
    row();
    expect(widget.handleMouse!({ type: "click", button: "left", x: 14, y: 0 } as never)).toEqual({ handled: true });
    expect(row()).toContain("← ▸ two.png");
    expect(stripAnsi(widget.render(1).at(-1)!)).toBe("");

    text = `/tmp/new.png ${text}`;
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    expect(row()).toContain("← ▸ two.png");
  });

  it("opens, pages and closes by keyboard without replacing the regular-mode editor", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "'one.png''two.png'";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    const widget = factory({ mode: "regular", terminal: { rows: 40 }, requestRender: () => {} } as unknown as TUI);
    const row = () => widget.render(80).map(stripAnsi).at(-1)!;
    const f8 = shortcuts.get("f8")!;
    expect(row()).toBe("▸ one.png  ▸ two.png");
    await f8(ctx);
    expect(row()).toBe("▾ one.png  ▸ two.png");
    await f8(ctx);
    expect(row()).toBe("▸ one.png  ▾ two.png");
    await f8(ctx);
    expect(widget.render(80).map(stripAnsi)).toEqual(["▸ one.png  ▸ two.png"]);
    expect(text).toBe("'one.png''two.png'");
  });

  it("observes interactive submission without changing images, text, or return action", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "a.png"; await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const event = { source: "interactive", text, images: [{ type: "image", mimeType: "image/png", data: "fixture" }] };
    const original = structuredClone(event);
    expect(await handlers.get("input")!(event, ctx)).toBeUndefined();
    expect(event).toEqual(original);
    expect(setWidget).toHaveBeenLastCalledWith("pi-img-preview", undefined);
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    expect(setWidget).toHaveBeenLastCalledWith("pi-img-preview", undefined);
  });

  it("previews the verified Finder path without rewriting the editor", async () => {
    await handlers.get("session_start")!({}, ctx);
    vi.mocked(resolvePreviewPath).mockResolvedValueOnce("/actual/photo.jpg");
    text = "'/dropped/photo.jpg'";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const imageLoader = vi.mocked(createImageLoader).mock.results[0]!.value;
    expect(imageLoader.load).toHaveBeenCalledWith("/actual/photo.jpg", expect.any(AbortSignal));
    expect(text).toBe("'/dropped/photo.jpg'");
    expect(setWidget).toHaveBeenCalledWith("pi-img-preview", expect.any(Function), { placement: "aboveEditor" });
  });

  it.each([true, false])("leaves submitted iCloud paths untouched with previews enabled=%s", async (enabled) => {
    if (!enabled) vi.stubEnv("NO_COLOR", "1");
    await handlers.get("session_start")!({}, ctx);
    const broken = "/home/test/Library/Mobile Documents/comappleCloudDocs/photo.jpg";
    const actual = broken.replace("comappleCloudDocs", "com~apple~CloudDocs");
    if (enabled) vi.mocked(resolvePreviewPath).mockResolvedValueOnce(actual);
    text = `Explain '${broken}'`;
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    expect(resolvePreviewPath).toHaveBeenCalledTimes(enabled ? 1 : 0);
    const event = { source: "interactive", text, images: [{ type: "image", mimeType: "image/png", data: "fixture" }] };
    const original = structuredClone(event);
    expect(await handlers.get("input")!(event, ctx)).toBeUndefined();
    expect(event).toEqual(original);
    expect(resolvePreviewPath).toHaveBeenCalledTimes(enabled ? 1 : 0);
  });

  it("does not clear an interactive draft for extension- or RPC-origin input", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "a.png"; await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const calls = setWidget.mock.calls.length;
    handlers.get("input")!({ source: "extension", text: "hello" }, ctx);
    handlers.get("input")!({ source: "rpc", text: "hello" }, ctx);
    expect(setWidget).toHaveBeenCalledTimes(calls);
  });

  it("cleans up on tree navigation, shutdown and reload without duplicate timers", async () => {
    await handlers.get("session_start")!({}, ctx);
    const firstLoader = vi.mocked(createImageLoader).mock.results[0]!.value as ReturnType<typeof createImageLoader>;
    text = "a.png"; await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    await handlers.get("session_tree")!({}, ctx);
    expect(firstLoader.dispose).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(1);
    await handlers.get("session_shutdown")!({ reason: "reload" }, ctx);
    expect(vi.getTimerCount()).toBe(0);
    expect(setWidget).toHaveBeenLastCalledWith("pi-img-preview", undefined);
    await handlers.get("session_start")!({ reason: "reload" }, ctx);
    expect(vi.getTimerCount()).toBe(1);
    await handlers.get("session_shutdown")!({}, ctx);
    await handlers.get("session_shutdown")!({}, ctx);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports state and decode results without exposing paths or editing input", async () => {
    await handlers.get("session_start")!({}, ctx);
    await commands.get("img-preview-status")!("", ctx);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("no image path observed"), "info");
    vi.mocked(resolvePreviewPath).mockResolvedValueOnce("/actual/photo.jpg");
    text = "'/dropped/photo.jpg'";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    await commands.get("img-preview-status")!("", ctx);
    const report = notify.mock.calls.at(-1)![0] as string;
    expect(report).toContain("pi-img-preview diagnostic 2");
    expect(report).toContain("mode=tui; state=active (truecolor); shown=1");
    expect(report).toContain("last=decoded 1x1 (fallback path)");
    expect(report).not.toMatch(/source=|home=|photo\.jpg|\/dropped\/|\/actual\//);
    expect(text).toBe("'/dropped/photo.jpg'");
  });

  it("keeps the last image result while the user types the status command", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "./photo.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const loader = vi.mocked(createImageLoader).mock.results[0]!.value;
    const calls = vi.mocked(loader.load).mock.calls.length;
    for (const draft of ["/", "/img-prev", "  /img-preview-status", "/img-preview-status "]) {
      text = draft;
      await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    }
    await commands.get("img-preview-status")!("", ctx);
    expect(loader.load).toHaveBeenCalledTimes(calls);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("last=decoded 1x1"), "info");
  });

  it("reports a skipped image and disabled previews rather than claiming success", async () => {
    await handlers.get("session_start")!({}, ctx);
    const loader = vi.mocked(createImageLoader).mock.results[0]!.value;
    vi.mocked(loader.load).mockResolvedValueOnce(undefined);
    text = "missing.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    await commands.get("img-preview-status")!("", ctx);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("last=skipped"), "info");
    vi.stubEnv("NO_COLOR", "1");
    await handlers.get("session_start")!({}, ctx);
    await commands.get("img-preview-status")!("", ctx);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("disabled (NO_COLOR or TERM=dumb)"), "info");
  });

  it("shrinks an open preview as a multi-line draft grows while preserving the minimum height", async () => {
    await handlers.get("session_start")!({}, ctx);
    const loader = vi.mocked(createImageLoader).mock.results[0]!.value;
    vi.mocked(loader.load).mockResolvedValue(raster(40, 40));
    text = "/tmp/tall.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    const widget = factory({ terminal: { rows: 28 }, requestRender: () => {} } as unknown as TUI);

    await shortcuts.get("f8")!(ctx);
    const oneLine = widget.render(80);
    expect(oneLine).toHaveLength(16);

    text = ["/tmp/tall.png", ...Array.from({ length: 11 }, (_, i) => `line ${i + 2}`)].join("\n");
    const twelveLines = widget.render(80);
    expect(twelveLines).toHaveLength(7);
    expect(oneLine.length).toBeGreaterThan(twelveLines.length);

    text = ["/tmp/tall.png", ...Array.from({ length: 24 }, (_, i) => `line ${i + 2}`)].join("\n");
    const twentyFiveLines = widget.render(80);
    expect(twentyFiveLines).toHaveLength(3);

    text = "/tmp/tall.png";
    expect(widget.render(80)).toHaveLength(16);
  });

  it("does not overwrite status with skipped when an in-flight decode is aborted", async () => {
    await handlers.get("session_start")!({}, ctx);
    const loader = vi.mocked(createImageLoader).mock.results[0]!.value as ReturnType<typeof createImageLoader>;
    text = "/tmp/first.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);

    vi.mocked(loader.load).mockImplementationOnce((_path, signal) =>
      new Promise((resolve) => {
        signal?.addEventListener("abort", () => resolve(undefined), { once: true });
      }));
    text = "/tmp/slow.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    text = "";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);

    await commands.get("img-preview-status")!("", ctx);
    expect(notify).toHaveBeenLastCalledWith(expect.not.stringContaining("last=skipped"), "info");
  });

  it("warns once and stays inactive for invalid configuration", async () => {
    vi.stubEnv("PI_IMG_PREVIEW_BACKGROUND", "bad");
    await handlers.get("session_start")!({}, ctx);
    expect(notify).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    expect(createImageLoader).not.toHaveBeenCalled();
  });
});
