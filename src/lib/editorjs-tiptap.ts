/**
 * Bridge between the stored rich-text format (Editor.js JSON, which the backend, the AI import and
 * editorJsToHtml use) and the Tiptap editor in RichTextEditor.
 *
 *  - editorJsToEditorHtml: stored blocks → HTML the editor's schema parses (custom nodes are marked with
 *    data attributes, see components/cms/editor/tiptap/extensions.ts).
 *  - tiptapToEditorJs: the editor's document → Editor.js blocks, so saving produces the same JSON and,
 *    through editorJsToHtml, the same HTML the website has always received.
 *
 * Block types the editor does not know are kept unchanged as "legacy" nodes, so nothing is lost.
 */

import type { JSONContent } from '@tiptap/core';
import type { EditorJsBlock, EditorJsData } from './editorjs-parser';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string) => escapeHtml(s).replace(/"/g, '&quot;');

const str = (v: unknown) => (typeof v === 'string' ? v : '');

// ---------------------------------------------------------------------------------------------
// Editor.js → editor HTML
// ---------------------------------------------------------------------------------------------

interface ListItemData {
  content?: string;
  meta?: { checked?: boolean };
  items?: (ListItemData | string)[];
}

function listHtml(style: string, items: (ListItemData | string)[]): string {
  const task = style === 'checklist';
  const tag = style === 'ordered' ? 'ol' : 'ul';
  const lis = items
    .map((raw) => {
      const item: ListItemData = typeof raw === 'string' ? { content: raw } : raw ?? {};
      const nested = item.items?.length ? listHtml(style, item.items) : '';
      const inner = `<p>${str(item.content)}</p>${nested}`;
      return task ? `<li data-type="taskItem" data-checked="${item.meta?.checked ? 'true' : 'false'}">${inner}</li>` : `<li>${inner}</li>`;
    })
    .join('');
  return task ? `<ul data-type="taskList">${lis}</ul>` : `<${tag}>${lis}</${tag}>`;
}

function blockToHtml(block: EditorJsBlock): string {
  const d = block.data ?? {};
  switch (block.type) {
    case 'paragraph':
      return `<p>${str(d.text)}</p>`;
    case 'header': {
      const level = Math.min(6, Math.max(1, Number(d.level) || 2));
      return `<h${level}>${str(d.text)}</h${level}>`;
    }
    case 'list':
      return listHtml(str(d.style) || 'unordered', Array.isArray(d.items) ? d.items : []);
    case 'quote':
      return `<blockquote data-caption="${escapeAttr(str(d.caption))}"><p>${str(d.text)}</p></blockquote>`;
    case 'code':
      return `<pre><code>${escapeHtml(str(d.code))}</code></pre>`;
    case 'table': {
      const rows: string[][] = Array.isArray(d.content) ? d.content : [];
      if (!rows.length) return '';
      const body = rows
        .map((row, r) => `<tr>${(row ?? []).map((cell) => (d.withHeadings && r === 0 ? `<th><p>${str(cell)}</p></th>` : `<td><p>${str(cell)}</p></td>`)).join('')}</tr>`)
        .join('');
      return `<table><tbody>${body}</tbody></table>`;
    }
    case 'image': {
      const url = str(d.file?.url) || str(d.url);
      if (!url) return '';
      const extra = { withBorder: !!d.withBorder, stretched: !!d.stretched, withBackground: !!d.withBackground };
      return `<img data-cms-image="" src="${escapeAttr(url)}" alt="${escapeAttr(str(d.alt))}" data-caption="${escapeAttr(str(d.caption))}" data-extra="${escapeAttr(JSON.stringify(extra))}">`;
    }
    case 'raw':
      return `<div data-raw-html="${escapeAttr(str(d.html))}"></div>`;
    case 'delimiter':
      return '<hr>';
    default:
      return `<div data-legacy-block="${escapeAttr(JSON.stringify(block))}"></div>`;
  }
}

/** Stored Editor.js data → HTML for the editor. Empty or invalid data gives an empty string. */
export function editorJsToEditorHtml(data: unknown): string {
  let parsed: EditorJsData | null = null;
  if (typeof data === 'string') {
    try {
      parsed = JSON.parse(data) as EditorJsData;
    } catch {
      return '';
    }
  } else if (data && typeof data === 'object') parsed = data as EditorJsData;
  if (!parsed || !Array.isArray(parsed.blocks)) return '';
  return parsed.blocks.map(blockToHtml).join('');
}

// ---------------------------------------------------------------------------------------------
// Editor document → Editor.js
// ---------------------------------------------------------------------------------------------

type Mark = NonNullable<JSONContent['marks']>[number];

/** Marks become tags in a fixed order, so the same formatting always gives the same HTML. */
const MARK_ORDER = ['link', 'bold', 'italic', 'underline', 'strike', 'code'];

function wrap(text: string, mark: Mark): string {
  switch (mark.type) {
    case 'bold':
      return `<b>${text}</b>`;
    case 'italic':
      return `<i>${text}</i>`;
    case 'underline':
      return `<u>${text}</u>`;
    case 'strike':
      return `<s>${text}</s>`;
    case 'code':
      return `<code>${text}</code>`;
    case 'link': {
      const href = str(mark.attrs?.href);
      if (!href) return text;
      const target = mark.attrs?.target ? ` target="${escapeAttr(str(mark.attrs.target))}"` : '';
      const rel = mark.attrs?.rel ? ` rel="${escapeAttr(str(mark.attrs.rel))}"` : '';
      return `<a href="${escapeAttr(href)}"${target}${rel}>${text}</a>`;
    }
    default:
      return text;
  }
}

/** Inline content (text with marks, hard breaks) → HTML. */
function inlineHtml(nodes: JSONContent[] | undefined): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === 'hardBreak') return '<br>';
      if (n.type !== 'text') return '';
      const marks = [...(n.marks ?? [])].sort((a, b) => MARK_ORDER.indexOf(b.type) - MARK_ORDER.indexOf(a.type));
      return marks.reduce((html, mark) => wrap(html, mark), escapeHtml(n.text ?? ''));
    })
    .join('');
}

/** Text blocks inside a container (list item, quote, cell) → one HTML string, paragraphs joined by <br>. */
function containerHtml(node: JSONContent): string {
  return (node.content ?? [])
    .filter((c) => c.type === 'paragraph' || c.type === 'heading')
    .map((c) => inlineHtml(c.content))
    .join('<br>');
}

function textContent(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(textContent).join('');
}

function listItems(list: JSONContent): ListItemData[] {
  const task = list.type === 'taskList';
  return (list.content ?? []).map((li) => {
    const nested = (li.content ?? []).filter((c) => c.type === 'bulletList' || c.type === 'orderedList' || c.type === 'taskList');
    return {
      content: containerHtml(li),
      meta: task ? { checked: !!li.attrs?.checked } : {},
      items: nested.flatMap(listItems),
    };
  });
}

function nodeToBlock(node: JSONContent): EditorJsBlock | null {
  const a = node.attrs ?? {};
  switch (node.type) {
    case 'paragraph':
      return { type: 'paragraph', data: { text: inlineHtml(node.content) } };
    case 'heading':
      return { type: 'header', data: { text: inlineHtml(node.content), level: Number(a.level) || 2 } };
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return {
        type: 'list',
        data: { style: node.type === 'orderedList' ? 'ordered' : node.type === 'taskList' ? 'checklist' : 'unordered', meta: {}, items: listItems(node) },
      };
    case 'blockquote':
      return { type: 'quote', data: { text: containerHtml(node), caption: str(a.caption), alignment: 'left' } };
    case 'codeBlock':
      return { type: 'code', data: { code: textContent(node) } };
    case 'table': {
      const rows = node.content ?? [];
      const withHeadings = !!rows[0]?.content?.length && rows[0].content.every((c) => c.type === 'tableHeader');
      return { type: 'table', data: { withHeadings, content: rows.map((r) => (r.content ?? []).map(containerHtml)) } };
    }
    case 'cmsImage': {
      let extra: Record<string, boolean> = {};
      try {
        extra = JSON.parse(str(a.extra) || '{}');
      } catch {
        extra = {};
      }
      return {
        type: 'image',
        data: {
          file: { url: str(a.src) },
          caption: str(a.caption),
          ...(a.alt ? { alt: str(a.alt) } : {}),
          withBorder: !!extra.withBorder,
          stretched: !!extra.stretched,
          withBackground: !!extra.withBackground,
        },
      };
    }
    case 'rawHtml':
      return { type: 'raw', data: { html: str(a.html) } };
    case 'horizontalRule':
      return { type: 'delimiter', data: {} };
    case 'legacyBlock':
      try {
        return JSON.parse(str(a.block)) as EditorJsBlock;
      } catch {
        return null;
      }
    default:
      return null;
  }
}

/** The editor's document → Editor.js data. Empty paragraphs at the end are dropped. */
export function tiptapToEditorJs(doc: JSONContent): EditorJsData {
  const blocks = (doc.content ?? []).map(nodeToBlock).filter((b): b is EditorJsBlock => b !== null);
  while (blocks.length && blocks[blocks.length - 1].type === 'paragraph' && !str(blocks[blocks.length - 1].data.text).trim()) blocks.pop();
  return { time: Date.now(), blocks };
}
