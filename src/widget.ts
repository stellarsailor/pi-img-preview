import { basename } from "node:path";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { renderHalfBlocks } from "./ansi.js";
import type { ColorMode, RGB } from "./config.js";
import type { Preview } from "./preview.js";

/** Minimum editor, footer, and status lines the widget must leave on screen. */
const MIN_CHROME_ROWS = 12;
/** Non-draft chrome (footer, status, editor borders) added to visible editor draft rows. */
const BASE_CHROME_ROWS = 9;
/** TUI editors scroll internally beyond this height, so longer drafts reserve no extra rows. */
const MAX_DRAFT_ROWS = 20;
const RESET = "\x1b[0m";
/** Dim + underline: the label row and its two edge arrows are the click targets. */
const LABEL_STYLE = "\x1b[2;4m";
const CLOSED = "▸";
const OPENED = "▾";
const PREVIOUS = "←";
const NEXT = "→";
/** Blank columns between two labels. */
const GAP = 2;
/** Blank column between an edge arrow and the labels, so the arrows read as buttons. */
const EDGE_GAP = 1;
/** Shorter than this, a label is cut past recognition, so the row stops there instead. */
const MIN_LABEL = 4;

export interface PreviewWidget {
  render(width: number): string[];
  handleMouse(event: { type: string; button: string; x: number; y: number }): { handled: true } | undefined;
  invalidate(): void;
  update(items: readonly Preview[]): void;
  cycle(): void;
}

interface Box {
  start: number;
  end: number;
  path: string;
}

interface Page {
  text: string;
  boxes: Box[];
  /** Column of a clickable edge arrow, or -1 when that side has nothing left to page. */
  previous: number;
  next: number;
}

function reserveRows(draft: string, width: number): number {
  const editorCols = Math.max(1, width - 4);
  let draftRows = 0;
  for (const line of draft.split("\n")) {
    draftRows += Math.max(1, Math.ceil(visibleWidth(line.replace(/\r$/, "")) / editorCols));
    if (draftRows >= MAX_DRAFT_ROWS) {
      draftRows = MAX_DRAFT_ROWS;
      break;
    }
  }
  return Math.max(MIN_CHROME_ROWS, BASE_CHROME_ROWS + draftRows);
}

/**
 * The open preview spans the full width and one label row under it holds every name side by side,
 * in draft order. Names that do not fit are paged with the edge arrows instead of stacking a row
 * per image, so extra image names never shrink the preview. Clicking a label opens it, clicking the
 * open label closes it, and the open label is always paged into view. An edge stays blank when
 * that side has nothing left to page, so no column is a dead target.
 */
export function createPreviewWidget(options: {
  mode: ColorMode;
  background: RGB;
  rows(): number;
  draft?: () => string;
  requestRender: () => void;
}): PreviewWidget {
  let items: readonly Preview[] = [];
  let selected: string | undefined;
  let cacheKey = "", lines: string[] = [], labels: { path: string; text: string; width: number }[] = [];
  let labelRow = -1, first = 0, reveal = false, page: Page = { text: "", boxes: [], previous: -1, next: -1 };

  const select = (path?: string) => {
    if (selected === path) return;
    selected = path;
    // Only a fresh selection pulls its own label into view; paging stays under the user's control.
    reveal = path !== undefined;
    cacheKey = "";
    options.requestRender();
  };

  /** One label row: names from `from`, cut to the columns the arrows leave, plus those arrows. */
  const draw = (from: number, width: number, edged: boolean): Page => {
    const edge = edged ? EDGE_GAP + 1 : 0;
    const left = edge, right = width - edge;
    const parts: string[] = [], boxes: Box[] = [];
    let cursor = 0, index = from;
    const pad = (to: number) => {
      parts.push(" ".repeat(Math.max(0, to - cursor)));
      cursor = to;
    };
    const previous = edged && from > 0 ? 0 : -1;
    if (previous >= 0) {
      parts.push(PREVIOUS);
      cursor = 1;
    }
    for (; index < labels.length; index++) {
      const label = labels[index]!;
      const start = boxes.length ? cursor + GAP : left;
      // A cut label is a poor click target, so only the first one on the row may be cut, and only
      // when it cannot fit whole at all. The rest wait behind the arrow.
      const available = right - start;
      if (boxes.length && label.width > available) break;
      const text = label.width <= available ? label.text : truncateToWidth(label.text, available, "");
      const cells = visibleWidth(text);
      if (cells < MIN_LABEL) break;
      pad(start);
      parts.push(text);
      cursor = start + cells;
      boxes.push({ start, end: cursor, path: label.path });
    }
    if (!boxes.length) return { text: "", boxes, previous: -1, next: -1 };
    const next = edged && index < labels.length ? width - 1 : -1;
    if (next >= 0) {
      pad(next);
      parts.push(NEXT);
    }
    return { text: parts.join(""), boxes, previous, next };
  };

  const build = (width: number, chromeRows: number): string[] => {
    labels = items.map((item) => {
      const text = `${item.path === selected ? OPENED : CLOSED} ${basename(item.path)}`;
      return { path: item.path, text, width: visibleWidth(text) };
    });
    const opened = items.findIndex((item) => item.path === selected);
    const out: string[] = [];
    // One preview at a time, so it gets the whole box; the label row costs one line.
    const budget = Math.max(2, options.rows() - chromeRows - 1);
    if (opened >= 0) out.push(...renderHalfBlocks(items[opened]!.image, options.mode, options.background, width, budget));
    labelRow = out.length;
    // Arrows take a column only when labels are cut off, so a short row keeps every column.
    const total = labels.reduce((sum, label) => sum + label.width, GAP * (labels.length - 1));
    const edged = labels.length > 1 && total > width;
    first = edged ? Math.min(Math.max(first, 0), labels.length - 1) : 0;
    page = draw(first, width, edged);
    // A label just opened has to be clickable even when F8 stepped to one that was paged off.
    if (reveal) {
      reveal = false;
      if (opened >= 0 && !page.boxes.some((box) => box.path === labels[opened]!.path)) {
        first = opened;
        page = draw(first, width, edged);
      }
    }
    return [...out, LABEL_STYLE + page.text + RESET];
  };

  const goTo = (next: number) => {
    if (next < 0 || next > labels.length - 1) return undefined;
    first = next;
    cacheKey = "";
    options.requestRender();
    return { handled: true } as const;
  };

  return {
    render(width) {
      if (width < 1) return [];
      const chromeRows = reserveRows(options.draft?.() ?? "", width);
      const key = `${width}|${options.rows()}|${chromeRows}|${first}`;
      if (key !== cacheKey) {
        cacheKey = key;
        lines = build(width, chromeRows);
      }
      return lines;
    },
    handleMouse(event) {
      if (event.type !== "click" || event.button !== "left" || event.y !== labelRow) return undefined;
      if (event.x === page.previous && page.previous >= 0) return goTo(first - 1);
      if (event.x === page.next && page.next >= 0) return goTo(first + 1);
      const box = page.boxes.find((candidate) => event.x >= candidate.start && event.x < candidate.end);
      if (!box) return undefined;
      select(selected === box.path ? undefined : box.path);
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
      const firstPath = first > 0 ? items[first]?.path : undefined;
      items = next;
      if (selected && !next.some((item) => item.path === selected)) {
        selected = undefined;
        reveal = false;
      }
      const position = next.findIndex((item) => item.path === firstPath);
      if (position >= 0) first = position;
      cacheKey = "";
      options.requestRender();
    },
  };
}
