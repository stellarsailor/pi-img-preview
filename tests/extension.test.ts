import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Component, TUI } from "@earendil-works/pi-tui";
import imagePreview from "../index.js";
import { resolvePreviewPath } from "../src/finder.js";
import { createImageLoader } from "../src/image.js";
import { LIMITS } from "../src/config.js";
import { stripAnsi } from "./helpers.js";

vi.mock("../src/image.js", () => ({
  createImageLoader: vi.fn(() => ({
    load: vi.fn(async () => ({ width: 1, height: 1, pixels: new Uint8Array([255, 0, 0, 255]) })),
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
      expect(widget.render(width).every((line) => stripAnsi(line).length <= width)).toBe(true);
      widget.invalidate();
    }
    expect(text).toBe("/tmp/pi-clipboard-test.png");
    expect(widget.handleInput).toBeUndefined();
  });

  it("keeps one preview open at a time and steps it with the edge buttons", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "/tmp/one.png /tmp/two.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    // Pi re-renders after every handled click, which is what refreshes the hit boxes.
    let rendered: Component | undefined;
    const requestRender = vi.fn(() => rendered?.render(80));
    const widget = factory({ terminal: { rows: 40 }, requestRender } as unknown as TUI);
    rendered = widget;

    const flat = (line: string) => stripAnsi(line).replace(/ {2,}/g, " ").replace(/ +$/, "");
    const rows = () => widget.render(80).map(flat);
    const click = (x: number, y: number) => widget.handleMouse!({ type: "click", button: "left", x, y } as never);
    expect(rows()).toEqual(["▸ one.png", "▸ two.png"]);

    // Opening the second image draws it full width and adds a pager row above the chips.
    expect(click(0, 1)).toEqual({ handled: true });
    expect(requestRender).toHaveBeenCalled();
    expect(rows()).toEqual(["▀", "◀ 2/2", "▸ one.png", "▾ two.png"]);

    // Opening another chip closes the first one: never two open previews.
    expect(click(0, 2)).toEqual({ handled: true });
    expect(rows()).toEqual(["▀", " 1/2 ▶", "▾ one.png", "▸ two.png"]);

    // ▶ sits in the last column and steps the open preview; the blank edge is not a click target.
    expect(click(0, 1)).toBeUndefined();
    expect(stripAnsi(widget.render(80)[1]!).length).toBe(80);
    expect(click(79, 1)).toEqual({ handled: true });
    expect(rows()).toEqual(["▀", "◀ 2/2", "▸ one.png", "▾ two.png"]);
    expect(click(79, 1)).toBeUndefined();
    expect(click(40, 1)).toBeUndefined();
    expect(click(0, 1)).toEqual({ handled: true });
    expect(rows()[1]).toBe(" 1/2 ▶");

    // Clicking the open chip closes it, and a preview line is left to Pi.
    expect(click(0, 2)).toEqual({ handled: true });
    expect(rows()).toEqual(["▸ one.png", "▸ two.png"]);
    expect(click(0, 9)).toBeUndefined();

    // Dropping the open path from the draft drops the preview with it.
    expect(click(0, 1)).toEqual({ handled: true });
    text = "/tmp/one.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    expect(rows()).toEqual(["▸ one.png"]);
  });

  it("opens, pages and closes by keyboard without replacing the regular-mode editor", async () => {
    await handlers.get("session_start")!({}, ctx);
    text = "one.png two.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    const factory = setWidget.mock.calls.at(-1)![1] as (tui: TUI) => Component;
    const widget = factory({ mode: "regular", terminal: { rows: 40 }, requestRender: () => {} } as unknown as TUI);
    const chips = () => widget.render(80).map(stripAnsi).filter((line) => /^[▸▾]/.test(line));
    const f8 = shortcuts.get("f8")!;
    expect(chips()).toEqual(["▸ one.png", "▸ two.png"]);
    await f8(ctx);
    expect(chips()).toEqual(["▾ one.png", "▸ two.png"]);
    await f8(ctx);
    expect(chips()).toEqual(["▸ one.png", "▾ two.png"]);
    await f8(ctx);
    expect(widget.render(80).map(stripAnsi)).toEqual(["▸ one.png", "▸ two.png"]);
    expect(text).toBe("one.png two.png");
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
    expect(imageLoader.load).toHaveBeenCalledWith("/actual/photo.jpg");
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

  it("reports the loaded source, state and observed decode result without editing input", async () => {
    await handlers.get("session_start")!({}, ctx);
    await commands.get("img-preview-status")!("", ctx);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("no image path observed"), "info");
    vi.mocked(resolvePreviewPath).mockResolvedValueOnce("/actual/photo.jpg");
    text = "'/dropped/photo.jpg'";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    await commands.get("img-preview-status")!("", ctx);
    const report = notify.mock.calls.at(-1)![0] as string;
    expect(report).toContain("pi-img-preview diagnostic 1");
    expect(report).toContain("source=file:");
    expect(report).not.toContain("\nhome=");
    expect(report).toContain("mode=tui; state=active (truecolor); shown=1");
    expect(report).toContain('"/dropped/photo.jpg" -> "/actual/photo.jpg": decoded 1x1');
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
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('"/work/photo.png": decoded 1x1'), "info");
  });

  it("reports a skipped image and disabled previews rather than claiming success", async () => {
    await handlers.get("session_start")!({}, ctx);
    const loader = vi.mocked(createImageLoader).mock.results[0]!.value;
    vi.mocked(loader.load).mockResolvedValueOnce(undefined);
    text = "missing.png";
    await vi.advanceTimersByTimeAsync(LIMITS.pollMs);
    await commands.get("img-preview-status")!("", ctx);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('"/work/missing.png": skipped'), "info");
    vi.stubEnv("NO_COLOR", "1");
    await handlers.get("session_start")!({}, ctx);
    await commands.get("img-preview-status")!("", ctx);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("disabled (NO_COLOR or TERM=dumb)"), "info");
  });

  it("warns once and stays inactive for invalid configuration", async () => {
    vi.stubEnv("PI_IMG_PREVIEW_BACKGROUND", "bad");
    await handlers.get("session_start")!({}, ctx);
    expect(notify).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    expect(createImageLoader).not.toHaveBeenCalled();
  });
});
