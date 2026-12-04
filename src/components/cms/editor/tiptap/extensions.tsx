'use client';

/**
 * Tiptap nodes for blocks the stored Editor.js format has and Tiptap does not (see lib/editorjs-tiptap.ts):
 * images with captions, raw HTML blocks, quote captions, and any other block kept unchanged.
 */

import React from 'react';
import { Node, mergeAttributes, type NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import Blockquote from '@tiptap/extension-blockquote';
import { Code2, Trash2 } from 'lucide-react';

/** Blockquote that keeps the Editor.js quote caption (shown on the website as the citation). */
export const QuoteWithCaption = Blockquote.extend({
  addAttributes() {
    return {
      caption: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-caption') ?? '',
        renderHTML: (attrs) => (attrs.caption ? { 'data-caption': attrs.caption } : {}),
      },
    };
  },
});

const deleteButton =
  'inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500';
const smallInput =
  'w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none';

// --- Image --------------------------------------------------------------------------------------

function ImageView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const { src, alt, caption } = node.attrs as { src: string; alt: string; caption: string };
  return (
    <NodeViewWrapper as="figure" className={`cms-rte-figure group relative ${selected ? 'is-selected' : ''}`} data-drag-handle>
      {/* eslint-disable-next-line @next/next/no-img-element -- user content at its own URL */}
      <img src={src} alt={alt} draggable={false} className="mx-auto max-w-full rounded-xl border border-slate-100" />
      <div contentEditable={false} className="mt-2 grid gap-1.5 sm:grid-cols-2">
        <input
          value={caption}
          onChange={(e) => updateAttributes({ caption: e.target.value })}
          placeholder="Caption (shown under the image)"
          aria-label="Image caption"
          className={smallInput}
        />
        <input
          value={alt}
          onChange={(e) => updateAttributes({ alt: e.target.value })}
          placeholder="Alt text (describes the image)"
          aria-label="Image alt text"
          className={smallInput}
        />
      </div>
      <button
        type="button"
        contentEditable={false}
        aria-label="Remove image"
        onClick={deleteNode}
        className={`${deleteButton} absolute right-2 top-2 bg-white/95 opacity-0 shadow-sm ring-1 ring-slate-200 transition-opacity group-hover:opacity-100 focus-visible:opacity-100`}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
      </button>
    </NodeViewWrapper>
  );
}

export const CmsImage = Node.create({
  name: 'cmsImage',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      src: { default: '' },
      alt: { default: '' },
      caption: { default: '', parseHTML: (el) => el.getAttribute('data-caption') ?? '' },
      extra: { default: '{}', parseHTML: (el) => el.getAttribute('data-extra') ?? '{}' },
    };
  },
  parseHTML() {
    // Also catches images pasted from other pages.
    return [{ tag: 'img[data-cms-image]' }, { tag: 'img[src]' }];
  },
  renderHTML({ HTMLAttributes }) {
    const { caption, extra, ...rest } = HTMLAttributes;
    return ['img', mergeAttributes(rest, { 'data-cms-image': '', 'data-caption': caption, 'data-extra': extra })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

// --- Raw HTML block -------------------------------------------------------------------------------

function RawHtmlView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const html = String(node.attrs.html ?? '');
  return (
    <NodeViewWrapper className={`cms-rte-raw ${selected ? 'is-selected' : ''}`} data-drag-handle>
      <div contentEditable={false} className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-2">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
          <Code2 className="h-3.5 w-3.5" aria-hidden />
          HTML block (shown as designed on the website)
          <button type="button" aria-label="Remove HTML block" onClick={deleteNode} className={`${deleteButton} ml-auto`}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
        <textarea
          value={html}
          onChange={(e) => updateAttributes({ html: e.target.value })}
          spellCheck={false}
          aria-label="HTML"
          rows={Math.min(14, Math.max(3, html.split('\n').length))}
          className="w-full resize-y rounded-md border border-slate-200 bg-white p-2 font-mono text-[11px] leading-relaxed text-slate-700 focus:border-brand-500 focus:outline-none"
        />
      </div>
    </NodeViewWrapper>
  );
}

export const RawHtml = Node.create({
  name: 'rawHtml',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { html: { default: '', parseHTML: (el) => el.getAttribute('data-raw-html') ?? '' } };
  },
  parseHTML() {
    return [{ tag: 'div[data-raw-html]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-raw-html': HTMLAttributes.html }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(RawHtmlView);
  },
});

// --- Any other stored block, kept unchanged ------------------------------------------------------

export const LegacyBlock = Node.create({
  name: 'legacyBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { block: { default: '{}', parseHTML: (el) => el.getAttribute('data-legacy-block') ?? '{}' } };
  },
  parseHTML() {
    return [{ tag: 'div[data-legacy-block]' }];
  },
  renderHTML({ HTMLAttributes }) {
    let type = 'unknown';
    try {
      type = String(JSON.parse(HTMLAttributes.block).type ?? 'unknown');
    } catch {
      // keep "unknown"
    }
    return [
      'div',
      { 'data-legacy-block': HTMLAttributes.block, class: 'cms-rte-legacy', contenteditable: 'false' },
      `“${type}” block, kept as it is (this editor cannot change it)`,
    ];
  },
});
