import { LIMITS } from "./config.js";
import { detectImagePaths } from "./detect.js";
import type { Raster } from "./image.js";

export interface Preview {
  path: string;
  image: Raster;
}

interface PreviewOptions {
  cwd: string;
  getText(): string;
  load(path: string, signal?: AbortSignal): Promise<Preview | undefined>;
  show(items: readonly Preview[]): void;
}

export function startPreview({ cwd, getText, load, show }: PreviewOptions) {
  let disposed = false, running = false, generation = 0;
  let text: string | undefined, suppressed: string | undefined;
  let paths: string[] = [];
  let visible: readonly Preview[] = [];
  let active: { path: string; controller: AbortController } | undefined;
  const ready = new Map<string, Preview>();

  const publish = () => {
    const unique = new Map<string, Preview>();
    for (const path of paths) {
      const item = ready.get(path);
      if (!item) continue;
      if (unique.has(item.path) || unique.size === LIMITS.images) ready.delete(path);
      else unique.set(item.path, item);
    }
    const items = [...unique.values()];
    if (items.length === visible.length &&
        items.every((item, index) => item.image === visible[index]!.image && item.path === visible[index]!.path)) return;
    visible = items;
    show(items);
  };

  const syncPaths = () => {
    const current = getText();
    if (current === text) return;
    text = current;
    if (current === suppressed) return;
    suppressed = undefined;
    const next = detectImagePaths(current, cwd);
    if (next.length === paths.length && next.every((path, index) => path === paths[index])) return;
    paths = next;
    generation++;
    for (const path of ready.keys()) if (!paths.includes(path)) ready.delete(path);
    if (active && !paths.includes(active.path)) active.controller.abort();
    publish();
  };

  const poll = () => {
    if (disposed) return;
    syncPaths();
    if (running || paths.length === 0) return;
    const revision = generation;
    const snapshot = paths;
    running = true;
    void (async () => {
      const resolved = new Set<string>();
      for (const path of snapshot) {
        const controller = new AbortController();
        active = { path, controller };
        let item: Preview | undefined;
        try { item = await load(path, controller.signal); } catch { /* An unreadable image is not an editor error. */ }
        finally { if (active?.controller === controller) active = undefined; }
        if (disposed) return;
        syncPaths();
        if (controller.signal.aborted) return;
        if (paths.includes(path)) {
          if (item) { ready.set(path, item); resolved.add(item.path); }
          else ready.delete(path);
          publish();
        }
        if (revision !== generation) return;
        if (resolved.size === LIMITS.images) break;
      }
    })().finally(() => {
      running = false;
      if (!disposed && revision !== generation && paths.length > 0) poll();
    });
  };

  const timer = setInterval(poll, LIMITS.pollMs);
  timer.unref();
  poll();

  return {
    clear(): void {
      if (disposed) return;
      suppressed = getText();
      text = suppressed;
      paths = [];
      ready.clear();
      generation++;
      active?.controller.abort();
      publish();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      clearInterval(timer);
      generation++;
      paths = [];
      ready.clear();
      active?.controller.abort();
      publish();
    },
  };
}
