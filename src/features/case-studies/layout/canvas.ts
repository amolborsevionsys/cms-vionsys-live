/**
 * Case-study canvas layout (layout version 2).
 *
 * Every block sits on a 12-column grid at a position and size of its own: x and w in columns,
 * y and h in rows of CANVAS_ROW_HEIGHT px (plus CANVAS_GAP between rows). The editor lets people drag
 * blocks anywhere and resize them; blocks snap to the grid and float up so the page has no holes.
 *
 * Rendering (CMS preview and website):
 *  - large screens: a CSS grid with the same 12 columns; each block is placed at its x / y / w / h.
 *    Rows grow when the content is taller than the box, so nothing is ever cut off.
 *  - small screens: blocks stack full width in reading order (top to bottom, then left to right).
 *
 * Version 1 layouts (rows → columns → blocks) and the templates convert with rowsToCanvas, so older
 * case studies open on the canvas unchanged.
 *
 * Shared by the CMS editor, the CMS preview and the website renderer. Keep it dependency-free.
 */

import {
  isBoundBlock,
  type Block,
  type BlockType,
  type BoundBlockType,
  type CaseStudyLayout,
  type RowStyle,
  type TemplateId,
} from './layout.types';
import { applyTemplate, buildTemplate, createRow, newId, normalizeBlock, normalizeLayout, normalizeRowStyle } from './layout.utils';

export const CANVAS_VERSION = 2;
export const CANVAS_COLS = 12;
/** Height of one grid row in px. Small, so heights can be set finely. */
export const CANVAS_ROW_HEIGHT = 24;
/** Space between blocks, horizontally and vertically, in px. */
export const CANVAS_GAP = 16;
export const CANVAS_MIN_W = 2;
/**
 * Width of the page in the editor at 100% zoom, in px: the website's case-study content width
 * (80rem container minus 2rem gutters each side), so the editor shows the real proportions.
 */
export const CANVAS_PAGE_WIDTH = 1216;
export const CANVAS_MAX_ITEMS = 300;

export interface CanvasItem {
  /** Same as block.id. */
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  block: Block;
  /** Optional box around the block (background and inner spacing). */
  style?: RowStyle;
}

export interface CanvasLayout {
  version: typeof CANVAS_VERSION;
  items: CanvasItem[];
}

/**
 * Width a new block starts with. Heights start at the minimum and the editor grows each block to fit
 * its content, so blocks are exactly as tall as what they show until someone makes them taller.
 */
export const DEFAULT_SIZE: Record<BlockType, { w: number; h: number }> = {
  hero: { w: 12, h: 2 },
  metrics: { w: 12, h: 2 },
  challenge: { w: 12, h: 2 },
  approach: { w: 12, h: 2 },
  process: { w: 12, h: 2 },
  gallery: { w: 12, h: 2 },
  testimonial: { w: 12, h: 2 },
  faq: { w: 12, h: 2 },
  cta: { w: 12, h: 2 },
  heading: { w: 12, h: 1 },
  text: { w: 12, h: 2 },
  image: { w: 6, h: 2 },
  table: { w: 12, h: 2 },
  file: { w: 4, h: 1 },
  divider: { w: 12, h: 1 },
};

/** Rows of CANVAS_ROW_HEIGHT needed to show `px` of content. */
export function rowsForHeight(px: number): number {
  return Math.max(1, Math.ceil((px + CANVAS_GAP) / (CANVAS_ROW_HEIGHT + CANVAS_GAP)));
}

/** Reading order: top to bottom, then left to right. Used for small screens and the layers list. */
export function sortItems(items: CanvasItem[]): CanvasItem[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x);
}

const bottom = (items: CanvasItem[]) => items.reduce((max, item) => Math.max(max, item.y + item.h), 0);

/** Version 1 rows → canvas: each column keeps its width, its blocks stack inside it. */
export function rowsToCanvas(layout: CaseStudyLayout): CanvasLayout {
  const items: CanvasItem[] = [];
  let top = 0;
  for (const row of layout.rows) {
    let x = 0;
    let rowHeight = 0;
    for (const col of row.columns) {
      let y = top;
      for (const block of col.blocks) {
        const h = DEFAULT_SIZE[block.type]?.h ?? 4;
        items.push({ id: block.id, x, y, w: col.span, h, block, ...(row.style ? { style: row.style } : {}) });
        y += h;
      }
      rowHeight = Math.max(rowHeight, y - top);
      x += col.span;
    }
    top += rowHeight;
  }
  return { version: CANVAS_VERSION, items };
}

/** Canvas → version 1 rows, one block per row in reading order (for template switches and AI import). */
export function canvasToRows(canvas: CanvasLayout): CaseStudyLayout {
  return { version: 1, rows: sortItems(canvas.items).map((item) => createRow([12], [[item.block]])) };
}

const int = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), min), max) : fallback;

/**
 * Validates untrusted canvas JSON (from the API or the database). Unknown blocks are dropped, bound
 * blocks are de-duplicated and positions are clamped to the grid. Null if it is not a canvas.
 */
export function normalizeCanvas(raw: unknown): CanvasLayout | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { version?: unknown; items?: unknown };
  if (r.version !== CANVAS_VERSION || !Array.isArray(r.items)) return null;

  const seenBound = new Set<string>();
  const items: CanvasItem[] = [];
  for (const rawItem of r.items.slice(0, CANVAS_MAX_ITEMS)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const it = rawItem as Record<string, unknown>;
    const block = normalizeBlock(it.block, seenBound);
    if (!block) continue;
    const w = int(it.w, 1, CANVAS_COLS, CANVAS_COLS);
    const x = int(it.x, 0, CANVAS_COLS - w, 0);
    const style = normalizeRowStyle(it.style);
    items.push({
      id: block.id,
      x,
      y: int(it.y, 0, 100_000, bottom(items)),
      w,
      h: int(it.h, 1, 500, DEFAULT_SIZE[block.type]?.h ?? 4),
      block,
      ...(style ? { style } : {}),
    });
  }
  return { version: CANVAS_VERSION, items };
}

/** Any stored layout (canvas or rows) as a canvas; case studies without one get the classic template. */
export function resolveCanvas(raw: unknown): CanvasLayout {
  const canvas = normalizeCanvas(raw);
  if (canvas) return canvas;
  const rows = normalizeLayout(raw);
  return rowsToCanvas(rows ?? buildTemplate('classic'));
}

export function canvasUsedBound(canvas: CanvasLayout): Set<BoundBlockType> {
  const used = new Set<BoundBlockType>();
  for (const item of canvas.items) if (isBoundBlock(item.block.type)) used.add(item.block.type as BoundBlockType);
  return used;
}

/** Switch template: sections are re-placed by the template, free blocks with content are kept at the end. */
export function applyTemplateToCanvas(canvas: CanvasLayout, templateId: TemplateId): CanvasLayout {
  return rowsToCanvas(applyTemplate(canvasToRows(canvas), templateId));
}

/* ---------------- Editing ---------------- */

/** Adds a block at the bottom of the page (or at `at`, e.g. where it was dropped). */
export function addItem(canvas: CanvasLayout, block: Block, at?: Partial<Pick<CanvasItem, 'x' | 'y' | 'w' | 'h'>>): CanvasLayout {
  const size = DEFAULT_SIZE[block.type] ?? { w: 12, h: 4 };
  const w = Math.min(at?.w ?? size.w, CANVAS_COLS);
  const item: CanvasItem = {
    id: block.id,
    x: Math.min(at?.x ?? 0, CANVAS_COLS - w),
    y: at?.y ?? bottom(canvas.items),
    w,
    h: at?.h ?? size.h,
    block,
  };
  return { ...canvas, items: [...canvas.items, item] };
}

/** Position and size changes from the grid (drag, resize, compaction). */
export function applyPositions(canvas: CanvasLayout, positions: { i: string; x: number; y: number; w: number; h: number }[]): CanvasLayout {
  const byId = new Map(positions.map((p) => [p.i, p]));
  let changed = false;
  const items = canvas.items.map((item) => {
    const p = byId.get(item.id);
    if (!p || (p.x === item.x && p.y === item.y && p.w === item.w && p.h === item.h)) return item;
    changed = true;
    return { ...item, x: p.x, y: p.y, w: p.w, h: p.h };
  });
  return changed ? { ...canvas, items } : canvas;
}

export function updateItemBlockData(canvas: CanvasLayout, id: string, data: unknown): CanvasLayout {
  return {
    ...canvas,
    items: canvas.items.map((item) => (item.id === id ? { ...item, block: { ...item.block, data } as Block } : item)),
  };
}

export function setItemStyle(canvas: CanvasLayout, id: string, patch: Partial<RowStyle>): CanvasLayout {
  return {
    ...canvas,
    items: canvas.items.map((item) => {
      if (item.id !== id) return item;
      const style: RowStyle = { background: 'none', padding: 'none', ...item.style, ...patch };
      const next: CanvasItem = { ...item, style };
      if (style.background === 'none' && style.padding === 'none') delete next.style;
      return next;
    }),
  };
}

export function removeItem(canvas: CanvasLayout, id: string): CanvasLayout {
  return { ...canvas, items: canvas.items.filter((item) => item.id !== id) };
}

/** Copy of a free block, placed right below the original (the grid pushes the rest down). */
export function duplicateItem(canvas: CanvasLayout, id: string): CanvasLayout {
  const source = canvas.items.find((item) => item.id === id);
  if (!source || isBoundBlock(source.block.type)) return canvas;
  const copyId = newId();
  const copy: CanvasItem = {
    ...source,
    id: copyId,
    y: source.y + source.h,
    block: JSON.parse(JSON.stringify({ ...source.block, id: copyId })) as Block,
  };
  return { ...canvas, items: [...canvas.items, copy] };
}
