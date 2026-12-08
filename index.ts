import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readConfig } from "./src/config.js";
import { resolvePreviewPath } from "./src/finder.js";
import { createImageLoader } from "./src/image.js";
import { startPreview, type Preview } from "./src/preview.js";
import { createPreviewWidget, type PreviewWidget } from "./src/widget.js";

const WIDGET = "pi-img-preview";
const STATUS_COMMAND = "img-preview-status";
const STATUS_PATH = `/${STATUS_COMMAND}`;
const STATUS_INPUT = new RegExp(`^${STATUS_PATH}(?:\\s|$)`);

export default function imagePreview(pi: ExtensionAPI): void {
  let preview: ReturnType<typeof startPreview> | undefined;
  let loader: ReturnType<typeof createImageLoader> | undefined;
  let widget: PreviewWidget | undefined;
  let state = "not started", lastLoad = "no image path observed", shown = 0;

  const stop = async () => {
    preview?.dispose();
    preview = undefined;
    const previous = loader;
    loader = undefined;
    await previous?.dispose();
    state = "stopped";
  };

  const start = async (ctx: ExtensionContext) => {
    await stop();
    lastLoad = "no image path observed";
    state = `inactive (${ctx.mode})`;
    if (ctx.mode !== "tui") return;
    let config;
    try { config = readConfig(); } catch (error) {
      state = "invalid configuration";
      ctx.ui.notify(`pi-img-preview: ${error instanceof Error ? error.message : String(error)}`, "warning");
      return;
    }
    state = config.enabled ? `active (${config.colorMode})` : "disabled (NO_COLOR or TERM=dumb)";
    if (!config.enabled) return;
    const { colorMode, background } = config;
    const imageLoader = loader = createImageLoader(background);
    preview = startPreview({
      cwd: ctx.cwd,
      getText: () => {
        const text = ctx.ui.getEditorText();
        const draft = text.trimStart();
        return STATUS_PATH.startsWith(draft) || STATUS_INPUT.test(draft) ? "" : text;
      },
      load: async (path, signal) => {
        if (signal?.aborted) return undefined;
        lastLoad = "checking image";
        try {
          const resolved = await resolvePreviewPath(path);
          if (signal?.aborted) return undefined;
          const image = await imageLoader.load(resolved, signal);
          if (signal?.aborted) return undefined;
          if (loader === imageLoader) {
            const result = image ? `decoded ${image.width}x${image.height}` : "skipped";
            lastLoad = resolved === path ? result : `${result} (fallback path)`;
          }
          return image && { path: resolved, image };
        } catch {
          if (loader === imageLoader && !signal?.aborted) lastLoad = "could not resolve or load image";
          return undefined;
        }
      },
      show(items: readonly Preview[]) {
        shown = items.length;
        if (!items.length) {
          widget = undefined;
          ctx.ui.setWidget(WIDGET, undefined);
          return;
        }
        if (widget) { widget.update(items); return; }
        ctx.ui.setWidget(WIDGET, (tui) => {
          widget = createPreviewWidget({
            mode: colorMode,
            background,
            rows: () => tui.terminal.rows,
            draft: () => ctx.ui.getEditorText(),
            requestRender: () => tui.requestRender(),
          });
          widget.update(items);
          return widget;
        }, { placement: "aboveEditor" });
      },
    });
  };

  pi.registerShortcut("f8", {
    description: "Cycle image previews, then close",
    handler: () => widget?.cycle(),
  });

  pi.registerCommand(STATUS_COMMAND, {
    description: "Show image-preview state and the last decode result",
    handler: async (_args, ctx) => {
      ctx.ui.notify(`pi-img-preview diagnostic 2\nmode=${ctx.mode}; state=${state}; shown=${shown}\nlast=${lastLoad}`, "info");
    },
  });

  pi.on("session_start", (_event, ctx) => start(ctx));
  pi.on("session_tree", (_event, ctx) => start(ctx));
  pi.on("session_shutdown", stop);
  pi.on("input", (event) => {
    if (event.source === "interactive") preview?.clear();
  });
  pi.on("user_bash", () => { preview?.clear(); });
}
