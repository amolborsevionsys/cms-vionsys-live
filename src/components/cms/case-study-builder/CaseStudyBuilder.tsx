'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactGridLayout, { useContainerWidth, verticalCompactor, type EventCallback, type Layout, type LayoutItem } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Copy,
  GripVertical,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { isBoundBlock, type Block, type BlockType, type RowStyle, type TemplateId } from '@/features/case-studies/layout/layout.types';
import { TEMPLATES, createBlock } from '@/features/case-studies/layout/layout.utils';
import {
  CANVAS_COLS,
  CANVAS_GAP,
  CANVAS_MIN_W,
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
import { Toolbox } from './Toolbox';
import { ImportReviewDialog } from './import/ImportReviewDialog';
import { answerToTextBlock, type ImportSectionId } from './import/apply-import';
import type { ImportResultPayload } from '../ai/AiPanel';
import type { CaseStudyExtraction } from '@/features/case-studies/import/import.schema';

const focusRing =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';
const toolButton = `inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const smallSelect = 'w-full cursor-pointer rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700';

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
 * than its content. The selected block is edited in the panel on the right.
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
  /** Block type being dragged from the toolbox (HTML drag events cannot read their data on dragover). */
  const toolDrag = useRef<BlockType | null>(null);

  const { width, containerRef, mounted } = useContainerWidth();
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

  const select = (id: string) => {
    setSelectedId(id);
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
    updateLayout((prev) => applyPositions(prev, [...positions]));
  };

  const onMeasure = useCallback((id: string, px: number) => {
    const rows = rowsForHeight(px);
    setContentRows((prev) => (prev[id] === rows ? prev : { ...prev, [id]: rows }));
  }, []);

  // --- Adding blocks ------------------------------------------------------------------------

  const canAdd = (type: BlockType) => !(isBoundBlock(type) && usedBound.has(type));

  const addAtEnd = (type: BlockType) => {
    if (!canAdd(type)) return;
    const block = createBlock(type);
    updateLayout((prev) => addItem(prev, block));
    select(block.id);
  };

  const onDrop = (positions: Layout, item: LayoutItem | undefined) => {
    const type = toolDrag.current;
    toolDrag.current = null;
    setIsMoving(false);
    if (!type || !item || !canAdd(type)) return;
    const block = createBlock(type);
    updateLayout((prev) => addItem(applyPositions(prev, [...positions]), block, { x: item.x, y: item.y, w: item.w, h: item.h }));
    select(block.id);
  };

  const requestDelete = (item: CanvasItem) => {
    // Free blocks with content get a confirmation; sections keep their content anyway.
    if (!isBoundBlock(item.block.type) && !isEmptyBlock(item.block, preview)) setPendingDelete(item.block);
    else {
      updateLayout((prev) => removeItem(prev, item.id));
      if (selectedId === item.id) setSelectedId(null);
    }
  };

  const nudge = (patch: (item: CanvasItem) => Partial<CanvasItem>) => {
    if (!selected) return;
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

  return (
    <div className="flex min-w-0 flex-1 overflow-hidden">
      <Toolbox
        layout={layout}
        templateId={templateId}
        usedBound={usedBound}
        selectedId={selectedId}
        onAddBlock={addAtEnd}
        onToolDragStart={(type) => {
          toolDrag.current = type;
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

      <div className="min-w-0 flex-1 overflow-y-auto bg-slate-100/60 px-6 py-6 pb-24">
        <div className="mx-auto w-full max-w-6xl space-y-4">
          {header}

          <div className="flex items-center gap-3">
            <p className="flex-1 text-[12px] text-slate-500">
              Drag blocks anywhere on the page and pull their edges to resize. They snap to a 12-column grid; on
              phones they stack from top to bottom.
            </p>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={history.onUndo}
                disabled={!history.canUndo}
                title="Undo (Ctrl+Z)"
                aria-keyshortcuts="Control+Z Meta+Z"
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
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
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
              >
                <Redo2 className="h-3.5 w-3.5" aria-hidden />
                Redo
              </button>
            </div>
          </div>

          <div ref={containerRef} className="relative min-h-40 rounded-xl border border-slate-200 bg-white p-0">
            {/* Column guides while something is moving */}
            {isMoving && (
              <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-12" style={{ columnGap: CANVAS_GAP }}>
                {Array.from({ length: CANVAS_COLS }, (_, i) => (
                  <div key={i} className="bg-brand-50/70" />
                ))}
              </div>
            )}

            {mounted && (
              <ReactGridLayout
                className="select-none"
                width={width}
                layout={gridLayout}
                gridConfig={{ cols: CANVAS_COLS, rowHeight: CANVAS_ROW_HEIGHT, margin: [CANVAS_GAP, CANVAS_GAP], containerPadding: [0, 0] }}
                dragConfig={{ enabled: true, cancel: `.${NO_DRAG}`, enableUserSelectHack: false }}
                resizeConfig={{ enabled: true, handles: ['e', 'w', 's', 'se', 'sw'], enableUserSelectHack: false }}
                dropConfig={{
                  enabled: true,
                  defaultItem: { w: 12, h: 4 },
                  onDragOver: () => {
                    const type = toolDrag.current;
                    if (!type || !canAdd(type)) return false;
                    return DEFAULT_SIZE[type];
                  },
                }}
                compactor={verticalCompactor}
                onLayoutChange={onLayoutChange}
                onDragStart={() => setIsMoving(true)}
                onResizeStart={() => setIsMoving(true)}
                onDragStop={onUserChange}
                onResizeStop={onUserChange}
                onDrop={onDrop}
              >
                {layout.items.map((item) => (
                  <div key={item.id} id={`block-${item.id}`}>
                    <CanvasBlock
                      item={item}
                      preview={preview}
                      isSelected={selectedId === item.id}
                      onSelect={() => setSelectedId(item.id)}
                      onDuplicate={() => updateLayout((prev) => duplicateItem(prev, item.id))}
                      onRemove={() => requestDelete(item)}
                      onMeasure={onMeasure}
                    />
                  </div>
                ))}
              </ReactGridLayout>
            )}

            {layout.items.length === 0 && (
              <p className="flex min-h-40 items-center justify-center px-6 text-center text-xs text-slate-500">
                The page is empty. Drag a block here from the toolbox, or click one to add it.
              </p>
            )}
          </div>

          {footer}
        </div>
      </div>

      {selected && (
        <Inspector
          // Remount after undo / redo so rich-text editors show the restored content.
          key={`${selected.id}-${history.version}`}
          item={selected}
          ctx={ctx}
          onClose={() => setSelectedId(null)}
          onChange={(data) => updateLayout((prev) => updateItemBlockData(prev, selected.id, data))}
          onStyle={(patch) => updateLayout((prev) => setItemStyle(prev, selected.id, patch))}
          onDuplicate={() => updateLayout((prev) => duplicateItem(prev, selected.id))}
          onRemove={() => requestDelete(selected)}
          onNudge={nudge}
          onMoveInOrder={moveInOrder}
          minH={contentRows[selected.id] ?? 1}
        />
      )}

      {importReview && (
        <ImportReviewDialog
          fileName={importReview.source.fileName}
          extraction={importReview.extraction}
          warnings={importReview.warnings}
          currentTemplate={templateId}
          onCancel={() => setImportReview(null)}
          onApply={(chosen, chosenTemplate) => {
            // Close the block editor first so rich-text editors re-open with the imported content.
            setSelectedId(null);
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
          setSelectedId(null);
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
            if (selectedId === pendingDelete.id) setSelectedId(null);
          }
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

// --- Block on the canvas ------------------------------------------------------------------------

function CanvasBlock({
  item,
  preview,
  isSelected,
  onSelect,
  onDuplicate,
  onRemove,
  onMeasure,
}: {
  item: CanvasItem;
  preview: CaseStudyRenderData;
  isSelected: boolean;
  onSelect: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onMeasure: (id: string, px: number) => void;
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
      role="button"
      tabIndex={0}
      aria-label={`${meta.label} block. Drag to move, drag an edge to resize, Enter to edit.`}
      aria-pressed={isSelected}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative h-full cursor-grab rounded-lg bg-white outline-none transition-shadow active:cursor-grabbing ${
        isSelected ? 'ring-2 ring-brand-500' : 'ring-1 ring-slate-200 hover:ring-slate-300 focus-visible:ring-2 focus-visible:ring-brand-400'
      }`}
    >
      {/* Label and actions, shown on hover or when selected */}
      <div
        className={`pointer-events-none absolute inset-x-1 -top-3 z-10 flex items-center gap-1 transition-opacity ${
          isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
        }`}
      >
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

      <div className={`h-full overflow-hidden rounded-lg ${rowContainerClass(item.style)}`}>
        <div ref={contentRef} className="pointer-events-none">
          {empty ? (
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

// --- Settings panel for the selected block ------------------------------------------------------

const BACKGROUND_OPTIONS: { value: RowStyle['background']; label: string }[] = [
  { value: 'none', label: 'No background' },
  { value: 'muted', label: 'Light grey' },
  { value: 'brand', label: 'Light blue' },
];
const PADDING_OPTIONS: { value: RowStyle['padding']; label: string }[] = [
  { value: 'none', label: 'No spacing' },
  { value: 'sm', label: 'Small spacing' },
  { value: 'md', label: 'Medium spacing' },
  { value: 'lg', label: 'Large spacing' },
];

function Inspector({
  item,
  ctx,
  minH,
  onClose,
  onChange,
  onStyle,
  onDuplicate,
  onRemove,
  onNudge,
  onMoveInOrder,
}: {
  item: CanvasItem;
  ctx: BoundEditorContext;
  minH: number;
  onClose: () => void;
  onChange: (data: unknown) => void;
  onStyle: (patch: Partial<RowStyle>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onNudge: (patch: (item: CanvasItem) => Partial<CanvasItem>) => void;
  onMoveInOrder: (dir: -1 | 1) => void;
}) {
  const meta = BLOCK_META[item.block.type];
  const Icon = meta.icon;
  const bound = isBoundBlock(item.block.type);
  const style = item.style ?? { background: 'none', padding: 'none' };

  return (
    <aside aria-label={`${meta.label} settings`} className="flex w-96 shrink-0 flex-col border-l border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5">
        <Icon className="h-4 w-4 text-slate-500" aria-hidden />
        <h2 className="text-sm text-slate-900">{meta.label}</h2>
        <button type="button" aria-label="Close settings" onClick={onClose} className={`ml-auto ${toolButton}`}>
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-3">
        <section className="space-y-2">
          <h3 className="text-xs text-slate-900">Content</h3>
          {bound ? (
            <BoundBlockEditor type={item.block.type as Parameters<typeof BoundBlockEditor>[0]['type']} ctx={ctx} />
          ) : (
            <FreeBlockEditor block={item.block} onChange={onChange} />
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-xs text-slate-900">Position and size</h3>
          <p className="text-[12px] text-slate-500">
            {item.w} of {CANVAS_COLS} columns wide, starting at column {item.x + 1}. Drag the block or its edges on the
            page, or use these buttons.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <NudgeButton label="Move up" icon={ArrowUp} onClick={() => onMoveInOrder(-1)} />
            <NudgeButton label="Move down" icon={ArrowDown} onClick={() => onMoveInOrder(1)} />
            <NudgeButton label="Move left" icon={ArrowLeft} disabled={item.x === 0} onClick={() => onNudge((it) => ({ x: it.x - 1 }))} />
            <NudgeButton
              label="Move right"
              icon={ArrowRight}
              disabled={item.x + item.w >= CANVAS_COLS}
              onClick={() => onNudge((it) => ({ x: it.x + 1 }))}
            />
            <NudgeButton label="Narrower" icon={Minus} disabled={item.w <= CANVAS_MIN_W} onClick={() => onNudge((it) => ({ w: it.w - 1 }))} />
            <NudgeButton
              label="Wider"
              icon={Plus}
              disabled={item.x + item.w >= CANVAS_COLS}
              onClick={() => onNudge((it) => ({ w: it.w + 1 }))}
            />
            <NudgeButton label="Shorter" icon={Minus} disabled={item.h <= minH} onClick={() => onNudge((it) => ({ h: Math.max(minH, it.h - 1) }))} />
            <NudgeButton label="Taller" icon={Plus} onClick={() => onNudge((it) => ({ h: it.h + 1 }))} />
          </div>
          <button
            type="button"
            onClick={() => onNudge(() => ({ x: 0, w: CANVAS_COLS }))}
            disabled={item.x === 0 && item.w === CANVAS_COLS}
            className={`inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden />
            Full width
          </button>
        </section>

        <section className="space-y-2">
          <h3 className="text-xs text-slate-900">Box</h3>
          <label className="block space-y-1">
            <span className="text-[12px] text-slate-500">Background</span>
            <select value={style.background} onChange={(e) => onStyle({ background: e.target.value as RowStyle['background'] })} className={smallSelect}>
              {BACKGROUND_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[12px] text-slate-500">Inner spacing</span>
            <select value={style.padding} onChange={(e) => onStyle({ padding: e.target.value as RowStyle['padding'] })} className={smallSelect}>
              {PADDING_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </section>
      </div>

      <div className="flex gap-2 border-t border-slate-200 p-3">
        {!bound && (
          <button
            type="button"
            onClick={onDuplicate}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50 ${focusRing}`}
          >
            <Copy className="h-3.5 w-3.5" aria-hidden />
            Duplicate
          </button>
        )}
        <button
          type="button"
          onClick={onRemove}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-rose-200 px-2 py-1.5 text-xs text-rose-700 hover:bg-rose-50 ${focusRing}`}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          {bound ? 'Remove from page' : 'Delete'}
        </button>
      </div>
    </aside>
  );
}

function NudgeButton({
  label,
  icon: Icon,
  disabled,
  onClick,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-200 px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </button>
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
