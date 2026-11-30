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
  load(path: string): Promise<Preview | undefined>;
  show(items: readonly Preview[]): void;
}

function sameSequence<T>(left: readonly T[], right: readonly T[], equal: (a: T, b: T) => boolean): boolean {
  return left.length === right.length && left.every((item, index) => equal(item, right[index]!));
}

export function startPreview({ cwd, getText, load, show }: PreviewOptions) {
  let disposed = false, running = false, generation = 0;
  let text: string | undefined, suppressed: string | undefined;
  let paths: string[] = [];
  let visible: readonly Preview[] = [];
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
    if (sameSequence(items, visible, (item, previous) => item.image === previous.image && item.path === previous.path)) return;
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
    if (sameSequence(next, paths, (a, b) => a === b)) return;
    paths = next;
    generation++;
    for (const path of ready.keys()) if (!paths.includes(path)) ready.delete(path);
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
        let item: Preview | undefined;
        try { item = await load(path); } catch { /* An unreadable image is not an editor error. */ }
        if (disposed) return;
        syncPaths();
        if (revision !== generation) return;
        if (item) { ready.set(path, item); resolved.add(item.path); }
        else ready.delete(path);
        publish();
        if (resolved.size === LIMITS.images) break;
      }
    })().finally(() => { running = false; });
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
      publish();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      clearInterval(timer);
      generation++;
      paths = [];
      ready.clear();
      publish();
    },
  };
}
