'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ReactGridLayout, { useContainerWidth, verticalCompactor, type EventCallback, type Layout, type LayoutItem } from 'react-grid-layout';
import { createScaledStrategy } from 'react-grid-layout/core';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  GripVertical,
  Keyboard,
  Minus,
  MoreHorizontal,
  Plus,
  Redo2,
  Shrink,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { isBoundBlock, type Block, type BlockType, type HeadingData, type RowStyle, type TemplateId } from '@/features/case-studies/layout/layout.types';
import { TEMPLATES } from '@/features/case-studies/layout/layout.utils';
import {
  CANVAS_COLS,
  CANVAS_GAP,
  CANVAS_MIN_W,
  CANVAS_PAGE_WIDTH,
  CANVAS_ROW_HEIGHT,
  DEFAULT_SIZE,
  addItem,
  applyPositions,
  canvasUsedBound,
  duplicateItem,
  removeItem,
  rowsForHeight,
  setItemStyle,
  sortItems,
  updateItemBlockData,
  type CanvasItem,
  type CanvasLayout,
} from '@/features/case-studies/layout/canvas';
import { LayoutBlock, rowContainerClass, type CaseStudyRenderData } from '@/components/case-study-layout/CaseStudyLayoutRenderer';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { BLOCK_META } from './block-meta';
import { BoundBlockEditor, FreeBlockEditor, type BoundEditorContext } from './BlockEditors';
import { RichTextEditor } from '../editor/RichTextEditor';
import { blockForTool, type ToolSpec } from './text-presets';
import { Toolbox } from './Toolbox';
import { ImportReviewDialog } from './import/ImportReviewDialog';
import { answerToTextBlock, type ImportSectionId } from './import/apply-import';
import type { ImportResultPayload } from '../ai/AiPanel';
import type { CaseStudyExtraction } from '@/features/case-studies/import/import.schema';
import { ZOOM_STEPS, useCanvasZoom } from './useCanvasZoom';

/** White space around the page inside its frame, in px (room for the block labels above the first row). */
const FRAME_PADDING = 32;
const FRAME_WIDTH = CANVAS_PAGE_WIDTH + 2 * FRAME_PADDING;
/** Empty rows kept below the last block, so there is always room to drop a new one. */
const SPARE_ROWS = 8;
/** Space around the frame inside the scrolling area, in px. */
const VIEW_PADDING = 24;

const focusRing =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';
const toolButton = `inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const barButton = `inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;

/** Elements inside a block that must not start a drag (buttons). */
const NO_DRAG = 'cs-no-drag';

export type UpdateLayout = (updater: (prev: CanvasLayout) => CanvasLayout, options?: { silent?: boolean }) => void;

export interface CaseStudyBuilderProps {
  layout: CanvasLayout;
  /** `silent` changes (grid compaction, auto-fit heights) do not mark the document as edited. */
  updateLayout: UpdateLayout;
  templateId: TemplateId;
  onTemplateChange: (templateId: TemplateId) => void;
  ctx: BoundEditorContext & { challengeHtml: string };
  /** Rendered above the canvas (title, slug, errors). */
  header?: React.ReactNode;
  /** Rendered below the canvas. */
  footer?: React.ReactNode;
  /** Saved case study id (AI import and Ask AI need it). */
  caseStudyId?: string;
  /** Apply reviewed AI-extracted content to the case study. */
  onApplyImport: (extraction: CaseStudyExtraction, selected: Set<ImportSectionId>, templateId: TemplateId) => void;
  /** Undo / redo of the whole case study (kept by the editor shell). `version` changes on every undo or redo. */
  history: { canUndo: boolean; canRedo: boolean; version: number; onUndo: () => void; onRedo: () => void };
}

/**
 * Case-study page canvas. Blocks sit on a 12-column grid: drag them anywhere, resize them from any
 * side, and they snap to the grid and float up so the page has no holes. A block is never shorter
 * than its content. Click a block to edit it right there; its options are in the bar above it.
 */
export function CaseStudyBuilder({
  layout,
  updateLayout,
  templateId,
  onTemplateChange,
  ctx,
  header,
  footer,
  caseStudyId,
  onApplyImport,
  history,
}: CaseStudyBuilderProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingTemplate, setPendingTemplate] = useState<TemplateId | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Block | null>(null);
  const [importReview, setImportReview] = useState<ImportResultPayload<CaseStudyExtraction> | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  /** Rows each block's content needs (measured); blocks cannot be resized smaller than this. */
  const [contentRows, setContentRows] = useState<Record<string, number>>({});
  /** Tool being dragged from the toolbox (HTML drag events cannot read their data on dragover). */
  const toolDrag = useRef<ToolSpec | null>(null);
  /**
   * The selected block's height when editing started. Editing happens inside the block, and a form can be
   * taller than the finished content, so the block grows while it is open and gets this height back after.
   */
  const editStart = useRef<{ id: string; h: number } | null>(null);

  /** Width of the block being resized, shown on it while the edge is pulled. */
  const [liveWidth, setLiveWidth] = useState<{ id: string; w: number } | null>(null);

  // The page is always CANVAS_PAGE_WIDTH wide (the website's content width) and is scaled to the zoom.
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const { width: available, containerRef, mounted } = useContainerWidth({ initialWidth: FRAME_WIDTH });
  const zoomCtl = useCanvasZoom(FRAME_WIDTH, available, viewportRef, frameRef);
  const zoom = zoomCtl.zoom;
  const positionStrategy = useMemo(() => createScaledStrategy(zoom), [zoom]);
  /** Unscaled height of the page frame, so the scaled frame takes the right amount of space. */
  const [frameHeight, setFrameHeight] = useState(0);
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setFrameHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [mounted]);

  const usedBound = useMemo(() => canvasUsedBound(layout), [layout]);
  const selected = layout.items.find((item) => item.id === selectedId) ?? null;

  // Data the block previews render, built from the live editor state.
  const { doc } = ctx;
  const preview: CaseStudyRenderData = {
    title: doc.title || 'Untitled case study',
    clientName: doc.clientName,
    industry: doc.industry,
    engagementType: doc.engagementType,
    heroImage: doc.featuredImage,
    heroImageAlt: doc.featuredImageAlt,
    excerpt: doc.excerpt,
    challengeHtml: ctx.challengeHtml,
    approachHtml: doc.approachHtml,
    resultStats: doc.resultStats,
    processSteps: doc.processSteps,
    mediaGallery: doc.mediaGallery,
    faqs: doc.faqs,
    testimonial: doc.testimonialQuote
      ? { quote: doc.testimonialQuote, name: doc.testimonialName, designation: doc.testimonialDesignation, company: doc.testimonialCompany }
      : null,
    cta: doc.ctaHeading
      ? { heading: doc.ctaHeading, body: doc.ctaBody, buttonLabel: doc.ctaButtonLabel, buttonUrl: doc.ctaButtonUrl }
      : null,
    layout,
  };

  /** Opens a block for editing (or closes the open one), giving the block it leaves its own height back. */
  const changeSelection = (id: string | null) => {
    if (id === selectedId) return;
    const left = editStart.current;
    if (left) {
      updateLayout(
        (prev) => ({ ...prev, items: prev.items.map((it) => (it.id === left.id && left.h > 0 && it.h > left.h ? { ...it, h: left.h } : it)) }),
        { silent: true }
      );
      // Forget the editing-size measurement; the finished content is measured again straight away.
      setContentRows((prev) => {
        if (!(left.id in prev)) return prev;
        const next = { ...prev };
        delete next[left.id];
        return next;
      });
    }
    // -1: a block added just now is not in the layout yet; its height is filled in once it is.
    editStart.current = id ? { id, h: layout.items.find((it) => it.id === id)?.h ?? -1 } : null;
    setSelectedId(id);
  };
  useEffect(() => {
    if (selected && editStart.current?.id === selected.id && editStart.current.h < 0) editStart.current = { id: selected.id, h: selected.h };
  });

  const select = (id: string) => {
    changeSelection(id);
    requestAnimationFrame(() => document.getElementById(`block-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  };

  // --- Grid <-> canvas --------------------------------------------------------------------

  const gridLayout: Layout = useMemo(
    () =>
      layout.items.map((item): LayoutItem => {
        const minH = Math.max(1, contentRows[item.id] ?? 1);
        return { i: item.id, x: item.x, y: item.y, w: item.w, h: Math.max(item.h, minH), minW: CANVAS_MIN_W, minH };
      }),
    [layout.items, contentRows]
  );

  const differs = (positions: Layout) =>
    positions.some((p) => {
      const item = layout.items.find((it) => it.id === p.i);
      return item && (item.x !== p.x || item.y !== p.y || item.w !== p.w || item.h !== p.h);
    });

  // Compaction and auto-fit heights: keep the canvas in step without marking the document edited.
  const onLayoutChange = (positions: Layout) => {
    if (differs(positions)) updateLayout((prev) => applyPositions(prev, [...positions]), { silent: true });
  };
  // A finished drag or resize is an edit.
  const onUserChange: EventCallback = (positions) => {
    setIsMoving(false);
    setLiveWidth(null);
    updateLayout((prev) => applyPositions(prev, [...positions]));
  };
  // A height the user sets on the open block is the one it keeps when editing ends.
  const onResizeStop: EventCallback = (positions, old, item, ...rest) => {
    if (item && editStart.current?.id === item.i) editStart.current = { id: item.i, h: item.h };
    onUserChange(positions, old, item, ...rest);
  };
  const onResize: EventCallback = (_positions, _old, item) => {
    if (item) setLiveWidth((prev) => (prev?.id === item.i && prev.w === item.w ? prev : { id: item.i, w: item.w }));
  };

  // Keep empty rows below the last block so there is room to drop new blocks at the end.
  const lastRow = gridLayout.reduce((max, l) => Math.max(max, l.y + l.h), 0);
  const gridMinHeight = (lastRow + SPARE_ROWS) * (CANVAS_ROW_HEIGHT + CANVAS_GAP);

  const onMeasure = useCallback((id: string, px: number) => {
    const rows = rowsForHeight(px);
    setContentRows((prev) => (prev[id] === rows ? prev : { ...prev, [id]: rows }));
  }, []);

  // --- Adding blocks ------------------------------------------------------------------------

  const canAdd = (type: BlockType) => !(isBoundBlock(type) && usedBound.has(type));

  const addAtEnd = (tool: ToolSpec) => {
    if (!canAdd(tool.type)) return;
    const block = blockForTool(tool);
    updateLayout((prev) => addItem(prev, block));
    select(block.id);
  };

  const onDrop = (positions: Layout, item: LayoutItem | undefined) => {
    const tool = toolDrag.current;
    toolDrag.current = null;
    setIsMoving(false);
    if (!tool || !item || !canAdd(tool.type)) return;
    const block = blockForTool(tool);
    updateLayout((prev) => addItem(applyPositions(prev, [...positions]), block, { x: item.x, y: item.y, w: item.w, h: item.h }));
    select(block.id);
  };

  const requestDelete = (item: CanvasItem) => {
    // Free blocks with content get a confirmation; sections keep their content anyway.
    if (!isBoundBlock(item.block.type) && !isEmptyBlock(item.block, preview)) setPendingDelete(item.block);
    else {
      updateLayout((prev) => removeItem(prev, item.id));
      if (selectedId === item.id) changeSelection(null);
    }
  };

  const nudge = (patch: (item: CanvasItem) => Partial<CanvasItem>) => {
    if (!selected) return;
    const change = patch(selected);
    if (change.h !== undefined && editStart.current?.id === selected.id) editStart.current = { id: selected.id, h: change.h };
    updateLayout((prev) => ({ ...prev, items: prev.items.map((it) => (it.id === selected.id ? { ...it, ...patch(it) } : it)) }));
  };

  /** Keyboard alternative to dragging: swap with the previous / next block in reading order. */
  const moveInOrder = (dir: -1 | 1) => {
    if (!selected) return;
    updateLayout((prev) => {
      const order = sortItems(prev.items);
      const index = order.findIndex((it) => it.id === selected.id);
      const other = order[index + dir];
      if (!other) return prev;
      const me = order[index];
      const next = new Map<string, Partial<CanvasItem>>();
      if (other.y === me.y) {
        next.set(me.id, { x: Math.min(other.x, CANVAS_COLS - me.w) });
        next.set(other.id, { x: Math.min(me.x, CANVAS_COLS - other.w) });
      } else if (dir < 0) {
        next.set(me.id, { y: other.y });
        next.set(other.id, { y: other.y + me.h });
      } else {
        next.set(other.id, { y: me.y });
        next.set(me.id, { y: me.y + other.h });
      }
      return { ...prev, items: prev.items.map((it) => (next.has(it.id) ? { ...it, ...next.get(it.id) } : it)) };
    });
  };

  // --- Keyboard -----------------------------------------------------------------------------
  // Not while typing in a field or while a dialog is open.
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key === '=' || e.key === '+') zoomCtl.zoomIn();
      else if (e.key === '-') zoomCtl.zoomOut();
      else if (e.key === '0') zoomCtl.setZoom(1);
      else if (e.key.toLowerCase() === 'd' && selected && !isBoundBlock(selected.block.type))
        updateLayout((prev) => duplicateItem(prev, selected.id));
      else return;
      e.preventDefault();
      return;
    }
    if (e.shiftKey && e.code === 'Digit1') {
      zoomCtl.fitWidth();
      e.preventDefault();
      return;
    }
    if (!selected) return;
    const { x, w } = selected;
    switch (e.key) {
      case 'Escape':
        changeSelection(null);
        break;
      case 'Delete':
      case 'Backspace':
        requestDelete(selected);
        break;
      case 'ArrowLeft':
        if (e.shiftKey) {
          if (w > CANVAS_MIN_W) nudge((it) => ({ w: it.w - 1 }));
        } else if (x > 0) nudge((it) => ({ x: it.x - 1 }));
        break;
      case 'ArrowRight':
        if (x + w < CANVAS_COLS) nudge((it) => (e.shiftKey ? { w: it.w + 1 } : { x: it.x + 1 }));
        break;
      case 'ArrowUp':
        moveInOrder(-1);
        break;
      case 'ArrowDown':
        moveInOrder(1);
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  const keyHandler = useRef(onKey);
  useLayoutEffect(() => {
    keyHandler.current = onKey;
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return;
      keyHandler.current(e);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  /** A click on the empty page (not on a block) clears the selection. */
  const onPageClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target === e.currentTarget || target.dataset.canvasBackground !== undefined || target.classList.contains('react-grid-layout'))
      changeSelection(null);
  };

  const zoomPercent = Math.round(zoom * 100);
  const zoomOptions = [...new Set([...ZOOM_STEPS.map((s) => Math.round(s * 100)), zoomPercent])].sort((a, b) => a - b);

  return (
    <div className="flex min-w-0 flex-1 overflow-hidden">
      <Toolbox
        layout={layout}
        templateId={templateId}
        usedBound={usedBound}
        selectedId={selectedId}
        onAddBlock={addAtEnd}
        onToolDragStart={(tool) => {
          toolDrag.current = tool;
          setIsMoving(true);
        }}
        onToolDragEnd={() => {
          toolDrag.current = null;
          setIsMoving(false);
        }}
        onPickTemplate={(id) => setPendingTemplate(id)}
        onSelectBlock={select}
        caseStudyId={caseStudyId}
        onImported={(result) => setImportReview(result as ImportResultPayload<CaseStudyExtraction>)}
        onInsertAnswer={(answer) => {
          const block = answerToTextBlock(answer);
          updateLayout((prev) => addItem(prev, block));
          select(block.id);
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Canvas toolbar: stays in place while the page scrolls */}
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
          <div className="flex gap-1">
            <button
              type="button"
              onClick={history.onUndo}
              disabled={!history.canUndo}
              title="Undo (Ctrl+Z)"
              aria-keyshortcuts="Control+Z Meta+Z"
              className={barButton}
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden />
              Undo
            </button>
            <button
              type="button"
              onClick={history.onRedo}
              disabled={!history.canRedo}
              title="Redo (Ctrl+Shift+Z or Ctrl+Y)"
              aria-keyshortcuts="Control+Shift+Z Control+Y Meta+Shift+Z"
              className={barButton}
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden />
              Redo
            </button>
          </div>
          <span aria-hidden className="h-5 w-px bg-slate-200" />
          <p className="min-w-0 flex-1 truncate text-[12px] text-slate-500">
            Drag a block to move it, pull its edges to resize. Ctrl + scroll to zoom.
          </p>
          <ShortcutsHelp />
          <div role="group" aria-label="Zoom" className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out (Ctrl+−)"
              onClick={zoomCtl.zoomOut}
              disabled={zoom <= ZOOM_STEPS[0]}
              className={toolButton}
            >
              <ZoomOut className="h-4 w-4" aria-hidden />
            </button>
            <select
              aria-label="Zoom level"
              value={zoomCtl.isFit ? 'fit' : String(zoomPercent)}
              onChange={(e) => (e.target.value === 'fit' ? zoomCtl.fitWidth() : zoomCtl.setZoom(Number(e.target.value) / 100))}
              className={`cursor-pointer rounded px-1 py-1 text-xs tabular-nums text-slate-700 hover:bg-slate-100 ${focusRing}`}
            >
              <option value="fit">{zoomCtl.isFit ? `Fit width (${zoomPercent}%)` : 'Fit width'}</option>
              {zoomOptions.map((p) => (
                <option key={p} value={String(p)}>
                  {p}%
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in (Ctrl+=)"
              onClick={zoomCtl.zoomIn}
              disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
              className={toolButton}
            >
              <ZoomIn className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        <div ref={viewportRef} className="min-h-0 flex-1 overflow-auto bg-slate-100/60" style={{ padding: VIEW_PADDING }}>
          {header && <div className="mx-auto mb-4 w-full max-w-6xl space-y-4">{header}</div>}

          {/* Measures the room for the page; the page itself is scaled to the zoom */}
          <div ref={containerRef} className="w-full">
            <div className="mx-auto" style={{ width: FRAME_WIDTH * zoom, height: frameHeight ? frameHeight * zoom : undefined }}>
              <div
                ref={frameRef}
                onClick={onPageClick}
                className="cs-canvas relative origin-top-left rounded-xl bg-white shadow-sm ring-1 ring-slate-200"
                style={{ width: FRAME_WIDTH, padding: FRAME_PADDING, transform: `scale(${zoom})` }}
              >
                <div className="relative" data-canvas-background="">
                  {/* Column guides: faint always, stronger while something moves */}
                  <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-12" style={{ columnGap: CANVAS_GAP }}>
                    {Array.from({ length: CANVAS_COLS }, (_, i) => (
                      <div key={i} className={`transition-colors ${isMoving ? 'bg-brand-50' : 'bg-slate-50'}`} />
                    ))}
                  </div>

                  {mounted && (
                    <ReactGridLayout
                      className="select-none"
                      style={{ minHeight: gridMinHeight }}
                      width={CANVAS_PAGE_WIDTH}
                      layout={gridLayout}
                      gridConfig={{ cols: CANVAS_COLS, rowHeight: CANVAS_ROW_HEIGHT, margin: [CANVAS_GAP, CANVAS_GAP], containerPadding: [0, 0] }}
                      dragConfig={{ enabled: true, cancel: `.${NO_DRAG}`, enableUserSelectHack: false }}
                      resizeConfig={{ enabled: true, handles: ['e', 'w', 's', 'se', 'sw'], enableUserSelectHack: false }}
                      dropConfig={{
                        enabled: true,
                        defaultItem: { w: 12, h: 4 },
                        onDragOver: (e) => {
                          const type = toolDrag.current?.type;
                          if (!type || !canAdd(type)) return false;
                          // react-grid-layout picks the drop cell from on-screen distances, which are scaled
                          // by the zoom; these offsets turn them back into page distances.
                          const rect = (e.target as Element | null)?.closest?.('.react-grid-layout')?.getBoundingClientRect();
                          if (!rect || zoom === 1) return DEFAULT_SIZE[type];
                          const k = 1 / zoom - 1;
                          return { ...DEFAULT_SIZE[type], dragOffsetX: (e.clientX - rect.left) * k, dragOffsetY: (e.clientY - rect.top) * k };
                        },
                      }}
                      positionStrategy={positionStrategy}
                      compactor={verticalCompactor}
                      onLayoutChange={onLayoutChange}
                      onDragStart={() => setIsMoving(true)}
                      onResizeStart={() => setIsMoving(true)}
                      onResize={onResize}
                      onDragStop={onUserChange}
                      onResizeStop={onResizeStop}
                      onDrop={onDrop}
                    >
                      {layout.items.map((item) => {
                        const isSelected = selectedId === item.id;
                        return (
                          // The open block sits above its neighbours so its menu and popups are not covered.
                          <div key={item.id} id={`block-${item.id}`} className={isSelected ? 'z-20' : undefined}>
                            <CanvasBlock
                              item={item}
                              preview={preview}
                              isSelected={isSelected}
                              liveWidth={liveWidth?.id === item.id ? liveWidth.w : null}
                              onSelect={() => changeSelection(item.id)}
                              onDuplicate={() => updateLayout((prev) => duplicateItem(prev, item.id))}
                              onRemove={() => requestDelete(item)}
                              onMeasure={onMeasure}
                              menu={
                                isSelected && (
                                  <BlockMenu
                                    item={item}
                                    zoom={zoom}
                                    minH={contentRows[item.id] ?? 1}
                                    onStyle={(patch) => updateLayout((prev) => setItemStyle(prev, item.id, patch))}
                                    onChange={(data) => updateLayout((prev) => updateItemBlockData(prev, item.id, data))}
                                    onNudge={nudge}
                                    onMoveInOrder={moveInOrder}
                                    onDuplicate={() => updateLayout((prev) => duplicateItem(prev, item.id))}
                                    onRemove={() => requestDelete(item)}
                                    onClose={() => changeSelection(null)}
                                  />
                                )
                              }
                              editor={
                                isSelected && (
                                  <InlineEditor
                                    // Remount after undo / redo so rich-text editors show the restored content.
                                    key={history.version}
                                    item={item}
                                    ctx={ctx}
                                    zoom={zoom}
                                    onChange={(data) => updateLayout((prev) => updateItemBlockData(prev, item.id, data))}
                                  />
                                )
                              }
                            />
                          </div>
                        );
                      })}
                    </ReactGridLayout>
                  )}

                  {layout.items.length === 0 && (
                    <p className="pointer-events-none absolute inset-x-0 top-16 px-6 text-center text-sm text-slate-500">
                      The page is empty. Drag a block here from the toolbox, or click one to add it.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {footer && <div className="mx-auto mt-4 w-full max-w-6xl">{footer}</div>}
        </div>
      </div>

      {importReview && (
        <ImportReviewDialog
          fileName={importReview.source.fileName}
          extraction={importReview.extraction}
          warnings={importReview.warnings}
          currentTemplate={templateId}
          onCancel={() => setImportReview(null)}
          onApply={(chosen, chosenTemplate) => {
            // Close the block editor first so rich-text editors re-open with the imported content.
            changeSelection(null);
            onApplyImport(importReview.extraction, chosen, chosenTemplate);
            setImportReview(null);
          }}
        />
      )}

      <ConfirmDialog
        isOpen={pendingTemplate !== null}
        title={`Switch to the ${TEMPLATES.find((t) => t.id === pendingTemplate)?.name ?? ''} template?`}
        message="Sections are rearranged to match the template. Your content is kept, and any extra blocks you added move to the end of the page."
        confirmLabel="Switch template"
        onConfirm={() => {
          if (pendingTemplate) onTemplateChange(pendingTemplate);
          setPendingTemplate(null);
          changeSelection(null);
        }}
        onCancel={() => setPendingTemplate(null)}
      />
      <ConfirmDialog
        isOpen={pendingDelete !== null}
        title={`Delete this ${pendingDelete ? BLOCK_META[pendingDelete.type].label.toLowerCase() : ''} block?`}
        message="Its content is removed from the page."
        confirmLabel="Delete block"
        isDanger
        onConfirm={() => {
          if (pendingDelete) {
            updateLayout((prev) => removeItem(prev, pendingDelete.id));
            if (selectedId === pendingDelete.id) changeSelection(null);
          }
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

// --- Keyboard shortcuts -------------------------------------------------------------------------

const SHORTCUTS: [keys: string, action: string][] = [
  ['Ctrl + Z', 'Undo'],
  ['Ctrl + Y', 'Redo (or Ctrl + Shift + Z)'],
  ['Ctrl + scroll', 'Zoom around the pointer'],
  ['Ctrl + = / Ctrl + −', 'Zoom in / out'],
  ['Ctrl + 0', 'Zoom to 100%'],
  ['Shift + 1', 'Fit the page to the width'],
  ['← →', 'Move the selected block one column'],
  ['Shift + ← →', 'Make it narrower / wider'],
  ['↑ ↓', 'Move it up / down the page'],
  ['Ctrl + D', 'Duplicate it'],
  ['Delete', 'Delete it'],
  ['Esc', 'Deselect'],
];

function ShortcutsHelp() {
  const ref = useRef<HTMLDetailsElement>(null);
  // Close on a click anywhere else.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = ref.current;
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);
  return (
    <details ref={ref} className="relative">
      <summary
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts"
        className={`${toolButton} list-none [&::-webkit-details-marker]:hidden`}
      >
        <Keyboard className="h-4 w-4" aria-hidden />
      </summary>
      <div className="absolute right-0 top-9 z-30 w-80 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
        <p className="mb-2 text-xs text-slate-900">Keyboard shortcuts</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12px]">
          {SHORTCUTS.map(([keys, action]) => (
            <React.Fragment key={keys}>
              <dt className="whitespace-nowrap font-mono text-[11px] text-slate-700">{keys}</dt>
              <dd className="text-slate-500">{action}</dd>
            </React.Fragment>
          ))}
        </dl>
      </div>
    </details>
  );
}

// --- Block on the canvas ------------------------------------------------------------------------

function CanvasBlock({
  item,
  preview,
  isSelected,
  liveWidth,
  onSelect,
  onDuplicate,
  onRemove,
  onMeasure,
  menu,
  editor,
}: {
  item: CanvasItem;
  preview: CaseStudyRenderData;
  isSelected: boolean;
  /** Columns while the block is being resized, else null. */
  liveWidth: number | null;
  onSelect: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onMeasure: (id: string, px: number) => void;
  /** Floating options menu, shown while the block is open. */
  menu?: React.ReactNode;
  /** The block's content in editable form, shown in place of the preview while the block is open. */
  editor?: React.ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const meta = BLOCK_META[item.block.type];
  const Icon = meta.icon;
  const bound = isBoundBlock(item.block.type);
  const empty = isEmptyBlock(item.block, preview);

  // Report the content's natural height (plus the box's inner spacing) so the block is never cut off.
  const styleKey = `${item.style?.background}-${item.style?.padding}`;
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const report = () => {
      const box = el.parentElement ? getComputedStyle(el.parentElement) : null;
      const padding = box ? parseFloat(box.paddingTop) + parseFloat(box.paddingBottom) : 0;
      onMeasure(item.id, el.offsetHeight + padding);
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [item.id, onMeasure, styleKey]);

  return (
    <div
      role={isSelected ? 'group' : 'button'}
      tabIndex={isSelected ? undefined : 0}
      aria-label={isSelected ? `${meta.label} block, editing` : `${meta.label} block. Drag to move, drag an edge to resize, Enter to edit.`}
      onClick={isSelected ? undefined : onSelect}
      onKeyDown={(e) => {
        // Only keys on the block itself: Enter and Space inside its editor are typing.
        if (isSelected || e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative h-full rounded-lg bg-white outline-none transition-shadow ${
        isSelected
          ? 'ring-2 ring-brand-500'
          : 'cursor-grab ring-1 ring-slate-200 hover:ring-slate-300 focus-visible:ring-2 focus-visible:ring-brand-400 active:cursor-grabbing'
      }`}
    >
      {menu}

      {/* Label and quick actions on hover (the open block has its full menu instead) */}
      {!isSelected && (
        <div className="pointer-events-none absolute inset-x-1 -top-3 z-10 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-900/85 px-1.5 py-0.5 text-[11px] text-white">
            <GripVertical className="h-3 w-3" aria-hidden />
            <Icon className="h-3 w-3" aria-hidden />
            {meta.label}
          </span>
          <span className="ml-auto flex gap-0.5 rounded-md bg-white/95 shadow-sm ring-1 ring-slate-200">
            {!bound && (
              <button
                type="button"
                aria-label={`Duplicate ${meta.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onDuplicate();
                }}
                className={`${NO_DRAG} pointer-events-auto ${toolButton}`}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
            <button
              type="button"
              aria-label={bound ? `Remove ${meta.label} from page` : `Delete ${meta.label}`}
              title={bound ? 'Removes it from the page. The content is kept and the section can be added back.' : 'Delete block'}
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className={`${NO_DRAG} pointer-events-auto ${toolButton} hover:bg-rose-50 hover:text-rose-700`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </button>
          </span>
        </div>
      )}

      {liveWidth !== null && (
        <span className="pointer-events-none absolute right-2 top-2 z-20 rounded-md bg-brand-600 px-2 py-0.5 text-xs tabular-nums text-white shadow">
          {liveWidth} / {CANVAS_COLS} columns
        </span>
      )}

      {/* Not clipped while open: the text editor's formatting bar can reach past the block's edge. */}
      <div className={`h-full rounded-lg ${isSelected ? '' : 'overflow-hidden'} ${rowContainerClass(item.style)}`}>
        <div ref={contentRef} className={isSelected ? `${NO_DRAG} cursor-auto` : 'pointer-events-none'}>
          {isSelected ? (
            editor
          ) : empty ? (
            <p className="flex items-center gap-2 p-3 text-xs text-slate-400">
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {meta.description}. Click to add content.
            </p>
          ) : (
            <LayoutBlock block={item.block} cs={preview} />
          )}
        </div>
      </div>
    </div>
  );
}

// --- Editing on the page ------------------------------------------------------------------------

/**
 * The open block's content, edited where it sits. Text, headings and the challenge / approach sections
 * are typed straight onto the page (select text for the formatting bar, type / to insert); the
 * structured sections show their fields inside the block.
 */
function InlineEditor({
  item,
  ctx,
  zoom,
  onChange,
}: {
  item: CanvasItem;
  ctx: BoundEditorContext;
  zoom: number;
  onChange: (data: unknown) => void;
}) {
  const block = item.block;
  switch (block.type) {
    case 'text':
      return (
        <RichTextEditor
          bare
          autoFocus
          initialJson={block.data.json}
          onChange={(html, json) => onChange({ html, json })}
          placeholder="Write here. Type / for headings, lists, tables, images and more."
        />
      );
    case 'heading':
      return <HeadingInput data={block.data} onChange={onChange} />;
    case 'challenge':
      return (
        <section>
          <h2 className="mb-4 text-2xl text-slate-900">The challenge</h2>
          <RichTextEditor bare autoFocus initialJson={ctx.challengeJson} onChange={ctx.onChallengeChange} placeholder="Describe the problem the client faced…" />
        </section>
      );
    case 'approach':
      return (
        <section>
          <h2 className="mb-4 text-2xl text-slate-900">Our approach</h2>
          <RichTextEditor
            bare
            autoFocus
            initialJson={ctx.doc.approachJson}
            onChange={(html, json) => ctx.onApproachChange(html, json)}
            placeholder="Explain how the problem was solved…"
          />
        </section>
      );
    default:
      return (
        // Fields are shown at screen size whatever the zoom (CSS zoom also scales the layout, so the form
        // still fits the block); text above stays at page scale, as it will look on the website.
        <div className="space-y-3 rounded-md bg-white p-3 text-left" style={{ zoom: 1 / zoom }}>
          {isBoundBlock(block.type) ? (
            <BoundBlockEditor type={block.type as Parameters<typeof BoundBlockEditor>[0]['type']} ctx={ctx} />
          ) : (
            <FreeBlockEditor block={block} onChange={onChange} />
          )}
        </div>
      );
  }
}

/** A heading typed on the page, at the size it will have on the website. */
function HeadingInput({ data, onChange }: { data: HeadingData; onChange: (data: unknown) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Grow with the text, like the heading itself.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [data.text, data.level]);
  return (
    <textarea
      ref={ref}
      autoFocus
      rows={1}
      value={data.text}
      aria-label="Heading text"
      placeholder="Type a heading"
      onFocus={(e) => {
        const end = e.currentTarget.value.length;
        e.currentTarget.setSelectionRange(end, end);
      }}
      // A heading is one line: Enter does not add a line break.
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault();
      }}
      onChange={(e) => onChange({ ...data, text: e.target.value.replace(/[\r\n]+/g, ' ') })}
      className={`block w-full resize-none overflow-hidden bg-transparent text-slate-900 outline-none placeholder:text-slate-300 ${
        data.level === 3 ? 'text-xl' : 'text-2xl'
      }`}
    />
  );
}

// --- Options menu over the open block ---------------------------------------------------------------

const BACKGROUND_OPTIONS: { value: RowStyle['background']; label: string }[] = [
  { value: 'none', label: 'No background' },
  { value: 'muted', label: 'Light grey' },
  { value: 'brand', label: 'Light blue' },
];
const WIDTH_PRESETS: { w: number; label: string }[] = [
  { w: 12, label: 'Full width' },
  { w: 9, label: '3/4 width' },
  { w: 8, label: '2/3 width' },
  { w: 6, label: '1/2 width' },
  { w: 4, label: '1/3 width' },
  { w: 3, label: '1/4 width' },
];
const PADDING_OPTIONS: { value: RowStyle['padding']; label: string }[] = [
  { value: 'none', label: 'No spacing' },
  { value: 'sm', label: 'Small spacing' },
  { value: 'md', label: 'Medium spacing' },
  { value: 'lg', label: 'Large spacing' },
];

const menuSelect = `${NO_DRAG} h-7 cursor-pointer rounded-md px-1 text-xs text-slate-700 hover:bg-slate-100 ${focusRing}`;
const menuButton = `${NO_DRAG} ${toolButton}`;
const menuDivider = <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" />;

/**
 * Every option for the open block, in one bar just above it: width, order, heading level, background,
 * spacing, height, duplicate and delete. Drawn at screen size whatever the zoom; drag the label to move
 * the block.
 */
function BlockMenu({
  item,
  zoom,
  minH,
  onStyle,
  onChange,
  onNudge,
  onMoveInOrder,
  onDuplicate,
  onRemove,
  onClose,
}: {
  item: CanvasItem;
  zoom: number;
  minH: number;
  onStyle: (patch: Partial<RowStyle>) => void;
  onChange: (data: unknown) => void;
  onNudge: (patch: (item: CanvasItem) => Partial<CanvasItem>) => void;
  onMoveInOrder: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const meta = BLOCK_META[item.block.type];
  const Icon = meta.icon;
  const bound = isBoundBlock(item.block.type);
  const style = item.style ?? { background: 'none', padding: 'none' };
  // Blocks on the right open their menu leftwards so it stays on the page.
  const alignRight = item.x + item.w > CANVAS_COLS - 4 && item.x > 0;
  const widths = WIDTH_PRESETS.some((p) => p.w === item.w) ? WIDTH_PRESETS : [...WIDTH_PRESETS, { w: item.w, label: `${item.w}/12 width` }];

  return (
    <div
      role="toolbar"
      aria-label={`${meta.label} options`}
      onClick={(e) => e.stopPropagation()}
      style={{ transform: `scale(${1 / zoom})`, transformOrigin: alignRight ? 'bottom right' : 'bottom left' }}
      className={`absolute bottom-full z-30 mb-2 flex items-center gap-0.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white p-1 shadow-lg ${
        alignRight ? 'right-0' : 'left-0'
      }`}
    >
      <span
        title="Drag to move the block"
        className="inline-flex h-7 cursor-grab items-center gap-1 rounded-md bg-slate-900/85 px-1.5 text-[11px] text-white active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5" aria-hidden />
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {meta.label}
      </span>
      {menuDivider}

      {item.block.type === 'heading' && (
        <>
          <select
            aria-label="Heading size"
            value={item.block.data.level}
            onChange={(e) => item.block.type === 'heading' && onChange({ ...item.block.data, level: Number(e.target.value) as 2 | 3 })}
            className={menuSelect}
          >
            <option value={2}>Heading 2</option>
            <option value={3}>Heading 3</option>
          </select>
          {menuDivider}
        </>
      )}

      <select
        aria-label="Width"
        value={item.w}
        onChange={(e) => {
          const w = Number(e.target.value);
          onNudge((it) => ({ w, x: Math.min(it.x, CANVAS_COLS - w) }));
        }}
        className={menuSelect}
      >
        {widths.map((p) => (
          <option key={p.w} value={p.w}>
            {p.label}
          </option>
        ))}
      </select>
      <button type="button" aria-label="Move up" title="Move up (↑)" onClick={() => onMoveInOrder(-1)} className={menuButton}>
        <ArrowUp className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button type="button" aria-label="Move down" title="Move down (↓)" onClick={() => onMoveInOrder(1)} className={menuButton}>
        <ArrowDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      {menuDivider}

      <select
        aria-label="Background"
        value={style.background}
        onChange={(e) => onStyle({ background: e.target.value as RowStyle['background'] })}
        className={menuSelect}
      >
        {BACKGROUND_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Inner spacing"
        value={style.padding}
        onChange={(e) => onStyle({ padding: e.target.value as RowStyle['padding'] })}
        className={menuSelect}
      >
        {PADDING_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <MoreOptions item={item} minH={minH} onNudge={onNudge} />
      {menuDivider}

      {!bound && (
        <button type="button" aria-label="Duplicate" title="Duplicate (Ctrl+D)" onClick={onDuplicate} className={menuButton}>
          <Copy className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
      <button
        type="button"
        aria-label={bound ? 'Remove from page' : 'Delete'}
        title={bound ? 'Remove from the page (the content is kept)' : 'Delete block'}
        onClick={onRemove}
        className={`${menuButton} hover:bg-rose-50 hover:text-rose-700`}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={onClose}
        title="Done (or click outside the block)"
        className={`${NO_DRAG} inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-brand-600 px-2 text-xs text-white hover:bg-brand-700 ${focusRing}`}
      >
        <Check className="h-3.5 w-3.5" aria-hidden />
        Done
      </button>
    </div>
  );
}

/** Less frequent options: move by a column, and the block's height. */
function MoreOptions({
  item,
  minH,
  onNudge,
}: {
  item: CanvasItem;
  minH: number;
  onNudge: (patch: (item: CanvasItem) => Partial<CanvasItem>) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);
  const row = `${NO_DRAG} flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
  return (
    <details ref={ref} className="relative">
      <summary aria-label="More options" title="More options" className={`${menuButton} list-none [&::-webkit-details-marker]:hidden`}>
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </summary>
      <div className="absolute left-0 top-9 z-40 w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
        <button type="button" className={row} disabled={item.x === 0} onClick={() => onNudge((it) => ({ x: it.x - 1 }))}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Move left a column
        </button>
        <button type="button" className={row} disabled={item.x + item.w >= CANVAS_COLS} onClick={() => onNudge((it) => ({ x: it.x + 1 }))}>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden /> Move right a column
        </button>
        <span aria-hidden className="my-1 block h-px bg-slate-100" />
        <button type="button" className={row} onClick={() => onNudge((it) => ({ h: it.h + 1 }))}>
          <Plus className="h-3.5 w-3.5" aria-hidden /> Add space below
        </button>
        <button type="button" className={row} disabled={item.h <= minH} onClick={() => onNudge((it) => ({ h: Math.max(minH, it.h - 1) }))}>
          <Minus className="h-3.5 w-3.5" aria-hidden /> Less space below
        </button>
        <button type="button" className={row} disabled={item.h <= minH} onClick={() => onNudge(() => ({ h: minH }))}>
          <Shrink className="h-3.5 w-3.5" aria-hidden /> Fit to content
        </button>
      </div>
    </details>
  );
}

/** True when a block would render nothing on the live page. */
function isEmptyBlock(block: Block, cs: CaseStudyRenderData): boolean {
  switch (block.type) {
    case 'hero':
      return false;
    case 'metrics':
      return !(cs.resultStats ?? []).some((s) => s.value || s.label);
    case 'challenge':
      return !cs.challengeHtml?.replace(/<[^>]*>/g, '').trim();
    case 'approach':
      return !cs.approachHtml?.replace(/<[^>]*>/g, '').trim();
    case 'process':
      return !(cs.processSteps ?? []).some((s) => s.title || s.description);
    case 'gallery':
      return !(cs.mediaGallery ?? []).some((m) => m.imagePath);
    case 'testimonial':
      return !cs.testimonial?.quote;
    case 'faq':
      return !(cs.faqs ?? []).some((f) => f.question);
    case 'cta':
      return !cs.cta?.heading;
    case 'heading':
      return !block.data.text.trim();
    case 'text':
      return !block.data.html.replace(/<[^>]*>/g, '').trim();
    case 'image':
    case 'file':
      return !block.data.url;
    case 'table':
      return !block.data.rows.some((r) => r.some((c) => c.trim()));
    case 'divider':
      return false;
    default:
      return true;
  }
}

export default CaseStudyBuilder;
