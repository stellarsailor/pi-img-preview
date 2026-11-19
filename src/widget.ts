import { basename } from "node:path";
import { renderHalfBlocks } from "./ansi.js";
import type { ColorMode, RGB } from "./config.js";
import type { Preview } from "./preview.js";

/** Editor, footer, and status lines the widget must leave on screen. */
// shortcut: fixed reserve, measure the real editor and footer heights if Pi exposes them.
const CHROME_ROWS = 12;
const RESET = "\x1b[0m";
/** Dim + underline: chips and pager arrows are the click targets. */
const CHIP = "\x1b[2;4m";

export interface PreviewWidget {
  render(width: number): string[];
  handleMouse(event: { type: string; button: string; x: number; y: number }): { handled: true } | undefined;
  invalidate(): void;
  update(items: readonly Preview[]): void;
  cycle(): void;
}

/**
 * Chips above the editor, one per image, with at most one open preview. Clicking a chip draws that
 * image full width above the chips; the pager row pins ◀ ▶ to the left and right edge to step the
 * open preview through the images in editor order. Clicking the same chip again closes it.
 */
export function createPreviewWidget(options: {
  mode: ColorMode;
  background: RGB;
  rows(): number;
  requestRender(): void;
}): PreviewWidget {
  let items: readonly Preview[] = [];
  let selected: string | undefined;
  let cacheKey = "", lines: string[] = [], chips: { row: number; path: string }[] = [];
  let pagerRow = -1, pagerWidth = 0, index = -1;

  const select = (path?: string) => {
    if (selected === path) return;
    selected = path;
    cacheKey = "";
    options.requestRender();
  };

  // Conservative: anything outside ASCII is counted as two columns, so a chip never overflows.
  const truncate = (text: string, max: number): string => {
    let out = "", used = 0;
    for (const character of text) {
      const width = character.codePointAt(0)! < 0x80 ? 1 : 2;
      if (used + width > max) return out;
      out += character;
      used += width;
    }
    return out;
  };

  /** ◀ ▶ pinned to the edges; an edge with no neighbour is blank, so it is never a dead target. */
  const pager = (position: number, total: number, width: number): string => {
    const label = truncate(` ${position + 1}/${total} `, Math.max(0, width - 2));
    const row = `${position > 0 ? "◀" : " "}${label.padEnd(Math.max(0, width - 2))}${position < total - 1 ? "▶" : " "}`;
    return CHIP + row.slice(0, width) + RESET;
  };

  const build = (width: number): string[] => {
    chips = [];
    pagerRow = -1;
    pagerWidth = width;
    index = items.findIndex((item) => item.path === selected);
    const open = index >= 0;
    const out: string[] = [];
    // One preview at a time, so it gets the whole box.
    const budget = Math.max(2, options.rows() - CHROME_ROWS - items.length - (open && items.length > 1 ? 1 : 0));
    if (open) out.push(...renderHalfBlocks(items[index]!.image, options.mode, options.background, width, budget));
    if (open && items.length > 1) {
      pagerRow = out.length;
      out.push(pager(index, items.length, width));
    }
    for (const item of items) {
      chips.push({ row: out.length, path: item.path });
      out.push(CHIP + truncate(`${item.path === selected ? "▾" : "▸"} ${basename(item.path)}`, width) + RESET);
    }
    return out;
  };

  return {
    render(width) {
      if (width < 1) return [];
      const key = `${width}|${options.rows()}`;
      if (key !== cacheKey) {
        cacheKey = key;
        lines = build(width);
      }
      return lines;
    },
    handleMouse(event) {
      if (event.type !== "click" || event.button !== "left") return undefined;
      if (event.y === pagerRow && pagerRow >= 0) {
        const next = event.x === 0 ? index - 1 : event.x >= pagerWidth - 1 ? index + 1 : index;
        if (next < 0 || next >= items.length || next === index) return undefined;
        select(items[next]!.path);
        return { handled: true };
      }
      const chip = chips.find((candidate) => candidate.row === event.y);
      if (!chip) return undefined;
      select(selected === chip.path ? undefined : chip.path);
      return { handled: true };
    },
    cycle() {
      const current = items.findIndex((item) => item.path === selected);
      select(items[current + 1]?.path);
    },
    invalidate() {
      cacheKey = "";
    },
    update(next) {
      items = next;
      if (selected && !next.some((item) => item.path === selected)) selected = undefined;
      cacheKey = "";
      options.requestRender();
    },
  };
}
