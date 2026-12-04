'use client';

/**
 * Rich-text editor (Tiptap). Tools appear where you work:
 *  - select text → a floating bar to format it (bold, italic, underline, strike, code, link, turn into…)
 *  - cursor in a table → a floating bar to add and remove rows and columns
 *  - type "/" → a menu at the cursor to insert headings, lists, tables, images and content blocks
 * Keyboard: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, Ctrl+B / I / U, Ctrl+Shift+S (strike), Ctrl+E (code), Ctrl+K (link),
 * Ctrl+Alt+1–4 (headings), Ctrl+Shift+7 / 8 / 9 (lists), Ctrl+Shift+B (quote), and Markdown shortcuts such as
 * "## " or "- " at the start of a line.
 *
 * Content is read and saved as Editor.js JSON (lib/editorjs-tiptap.ts), so stored data, the generated
 * HTML and the website are unchanged.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { NodeSelection, PluginKey } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import {
  Bold,
  Check,
  Code,
  Code2,
  Heading2,
  Heading3,
  Heading4,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Table as TableIcon,
  Type,
  Underline,
  Unlink,
  Upload,
  LayoutTemplate,
} from 'lucide-react';
import { MediaPicker } from '../media/MediaPicker';
import { editorJsToHtml, editorJsToText, type EditorJsData } from '@/lib/editorjs-parser';
import { editorJsToEditorHtml, tiptapToEditorJs } from '@/lib/editorjs-tiptap';
import { CmsImage, LegacyBlock, QuoteWithCaption, RawHtml } from './tiptap/extensions';

interface RichTextEditorProps {
  /** Stored Editor.js data (object or JSON string). */
  initialJson: unknown;
  onChange: (html: string, json: EditorJsData, text: string) => void;
  placeholder?: string;
  /** Smaller editor for use inside page-builder blocks. */
  compact?: boolean;
}

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500';
const barButton = `inline-flex h-7 min-w-7 cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 ${focusRing}`;
const barButtonOn = 'bg-brand-50 text-brand-700 hover:bg-brand-100 hover:text-brand-800';
const divider = <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" />;

// --- Content blocks (inserted as HTML blocks, same markup as before) -------------------------------

const CONTENT_BLOCKS: Record<string, string> = {
  faq: `<div class="faq-block my-6 p-6 bg-slate-50 border border-slate-200 rounded-xl">
  <h4 class="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4">Frequently Asked Questions</h4>
  <div class="space-y-4">
    <div>
      <p class="font-semibold text-slate-800">Q: Add your question here?</p>
      <p class="text-slate-600 mt-1">A: Add your detailed answer here. This will automatically generate Google FAQ schema.</p>
    </div>
  </div>
</div>`,
  stats: `<div class="stats-block my-6 grid grid-cols-2 md:grid-cols-3 gap-6 p-6 bg-indigo-50/30 border border-indigo-100 rounded-xl text-center">
  <div>
    <span class="text-3xl font-extrabold text-indigo-600 block">+150%</span>
    <span class="text-xs text-slate-500 font-medium mt-1">Lead Conversion</span>
  </div>
  <div>
    <span class="text-3xl font-extrabold text-indigo-600 block">10x</span>
    <span class="text-xs text-slate-500 font-medium mt-1">ROI Growth</span>
  </div>
</div>`,
  cta: `<div class="cta-block my-6 p-8 bg-indigo-600 text-white rounded-xl text-center">
  <h3 class="text-xl font-bold mb-2">Ready to transform your development cycle?</h3>
  <p class="text-indigo-100 text-sm mb-6 max-w-lg mx-auto">Get in touch with our tech architects to design a customized roadmap for your enterprise scaling.</p>
  <a href="https://vionsys.com/contact" class="inline-block px-5 py-2.5 bg-white text-indigo-600 font-bold rounded-lg text-xs hover:bg-slate-50 transition-colors shadow-sm">Talk to our Experts</a>
</div>`,
  testimonial: `<div class="testimonial-block my-6 p-6 border-l-4 border-indigo-500 bg-slate-50 rounded-r-xl">
  <p class="italic text-slate-700">"Vionsys delivered the application three weeks ahead of schedule. The code cleanliness and scalability is exceptional."</p>
  <div class="mt-4 flex items-center gap-3">
    <div>
      <p class="font-bold text-xs text-slate-800">Jane Smith</p>
      <p class="text-[10px] text-slate-400">VP Engineering, SaaS Solutions</p>
    </div>
  </div>
</div>`,
  callout: `<div class="callout-block my-6 p-4 border border-blue-200 bg-blue-50/30 text-blue-900 rounded-xl text-xs flex gap-2">
  <span class="font-bold">Info:</span>
  <p>Please note that this case study reflects a client project governed under strict NDA. Key metrics are verified by the board.</p>
</div>`,
  key_takeaways: `<div class="key-takeaways my-6 p-6 border border-emerald-200 bg-emerald-50/20 rounded-xl">
  <h4 class="font-bold text-emerald-800 text-sm mb-3">Key Takeaways</h4>
  <ul class="list-disc pl-5 space-y-1 text-slate-600 text-xs">
    <li>Transition to Next.js App Router reduced page load times by 40%.</li>
    <li>Prisma connection pooling avoided cold-start latency issues.</li>
  </ul>
</div>`,
};

// --- "/" menu -------------------------------------------------------------------------------------

type InsertAction = 'media' | 'upload';
interface SlashItem {
  id: string;
  label: string;
  hint: string;
  group: 'Text' | 'Insert' | 'Content blocks';
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  run: (editor: Editor) => void | InsertAction;
}

const rawBlock = (key: string) => (e: Editor) => {
  e.chain().focus().insertContent({ type: 'rawHtml', attrs: { html: CONTENT_BLOCKS[key] } }).run();
};

const SLASH_ITEMS: SlashItem[] = [
  { id: 'text', label: 'Text', hint: 'Plain paragraph', group: 'Text', keywords: 'paragraph p', icon: Type, run: (e) => void e.chain().focus().setParagraph().run() },
  { id: 'h2', label: 'Heading 2', hint: 'Section title · ## ', group: 'Text', keywords: 'h2 title heading', icon: Heading2, run: (e) => void e.chain().focus().setHeading({ level: 2 }).run() },
  { id: 'h3', label: 'Heading 3', hint: 'Sub-section · ### ', group: 'Text', keywords: 'h3 subtitle heading', icon: Heading3, run: (e) => void e.chain().focus().setHeading({ level: 3 }).run() },
  { id: 'h4', label: 'Heading 4', hint: 'Small heading', group: 'Text', keywords: 'h4 heading', icon: Heading4, run: (e) => void e.chain().focus().setHeading({ level: 4 }).run() },
  { id: 'bullet', label: 'Bulleted list', hint: '- ', group: 'Text', keywords: 'ul unordered bullet list', icon: List, run: (e) => void e.chain().focus().toggleBulletList().run() },
  { id: 'numbered', label: 'Numbered list', hint: '1. ', group: 'Text', keywords: 'ol ordered numbered list', icon: ListOrdered, run: (e) => void e.chain().focus().toggleOrderedList().run() },
  { id: 'checklist', label: 'Checklist', hint: '[ ] ', group: 'Text', keywords: 'todo task checklist checkbox', icon: ListChecks, run: (e) => void e.chain().focus().toggleTaskList().run() },
  { id: 'quote', label: 'Quote', hint: '> ', group: 'Text', keywords: 'blockquote quote citation', icon: Quote, run: (e) => void e.chain().focus().toggleBlockquote().run() },
  { id: 'code', label: 'Code', hint: '``` ', group: 'Text', keywords: 'code snippet pre', icon: Code2, run: (e) => void e.chain().focus().toggleCodeBlock().run() },
  { id: 'image', label: 'Image from library', hint: 'Pick from Media', group: 'Insert', keywords: 'image picture photo media library', icon: ImageIcon, run: () => 'media' },
  { id: 'upload', label: 'Upload image', hint: 'Or paste / drop one', group: 'Insert', keywords: 'image upload file picture', icon: Upload, run: () => 'upload' },
  { id: 'table', label: 'Table', hint: '3 × 3 with a header row', group: 'Insert', keywords: 'table grid rows columns', icon: TableIcon, run: (e) => void e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { id: 'divider', label: 'Divider', hint: '--- ', group: 'Insert', keywords: 'divider hr line separator rule', icon: Minus, run: (e) => void e.chain().focus().setHorizontalRule().run() },
  { id: 'faq', label: 'FAQ section', hint: 'HTML block', group: 'Content blocks', keywords: 'faq questions answers', icon: LayoutTemplate, run: rawBlock('faq') },
  { id: 'stats', label: 'Stats / key numbers', hint: 'HTML block', group: 'Content blocks', keywords: 'stats numbers metrics', icon: LayoutTemplate, run: rawBlock('stats') },
  { id: 'cta', label: 'CTA callout', hint: 'HTML block', group: 'Content blocks', keywords: 'cta call to action button', icon: LayoutTemplate, run: rawBlock('cta') },
  { id: 'testimonial', label: 'Client testimonial', hint: 'HTML block', group: 'Content blocks', keywords: 'testimonial quote client', icon: LayoutTemplate, run: rawBlock('testimonial') },
  { id: 'callout', label: 'NDA info box', hint: 'HTML block', group: 'Content blocks', keywords: 'nda info callout note', icon: LayoutTemplate, run: rawBlock('callout') },
  { id: 'takeaways', label: 'Key takeaways', hint: 'HTML block', group: 'Content blocks', keywords: 'key takeaways summary', icon: LayoutTemplate, run: rawBlock('key_takeaways') },
];

function filterSlash(query: string): SlashItem[] {
  const q = query.toLowerCase();
  if (!q) return SLASH_ITEMS;
  return SLASH_ITEMS.filter((i) => i.label.toLowerCase().includes(q) || i.keywords.includes(q) || i.id.startsWith(q));
}

interface SlashState {
  /** Position of the "/" and of the cursor; the text between is the query. */
  from: number;
  to: number;
  query: string;
  index: number;
  left: number;
  top: number;
  bottom: number;
}

// --- Helpers --------------------------------------------------------------------------------------

type BlockKind = 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'bullet' | 'numbered' | 'checklist' | 'quote' | 'code';

function currentBlock(e: Editor): BlockKind {
  if (e.isActive('taskList')) return 'checklist';
  if (e.isActive('orderedList')) return 'numbered';
  if (e.isActive('bulletList')) return 'bullet';
  if (e.isActive('codeBlock')) return 'code';
  if (e.isActive('blockquote')) return 'quote';
  for (const level of [1, 2, 3, 4, 5, 6] as const) if (e.isActive('heading', { level })) return `h${level}` as BlockKind;
  return 'p';
}

function turnInto(e: Editor, kind: BlockKind) {
  const c = e.chain().focus();
  switch (kind) {
    case 'p':
      return c.clearNodes().setParagraph().run();
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return c.clearNodes().setHeading({ level: Number(kind[1]) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
    case 'bullet':
      return e.isActive('bulletList') ? c.run() : c.toggleBulletList().run();
    case 'numbered':
      return e.isActive('orderedList') ? c.run() : c.toggleOrderedList().run();
    case 'checklist':
      return e.isActive('taskList') ? c.run() : c.toggleTaskList().run();
    case 'quote':
      return c.clearNodes().toggleBlockquote().run();
    case 'code':
      return c.clearNodes().setCodeBlock().run();
  }
}

/** "example.com" → "https://example.com"; site paths, anchors, mail and phone links stay as typed. */
function normalizeHref(value: string): string {
  const v = value.trim();
  if (!v) return '';
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(v)) return v;
  return `https://${v}`;
}

async function uploadImage(file: File): Promise<string | null> {
  const form = new FormData();
  form.append('files', file);
  try {
    const res = await fetch('/api/cms/upload', { method: 'POST', body: form });
    const data = await res.json();
    if (!data?.success) return null;
    return data.data?.assets?.[0]?.url || data.data?.url || null;
  } catch {
    return null;
  }
}

/**
 * Floating bars live next to the text, so they scroll with it in any panel. When there is no room above the
 * selection (top of a panel) they flip below it.
 */
const FORMAT_BAR = new PluginKey('cmsFormatBubble');
const TABLE_BAR = new PluginKey('cmsTableBubble');
const floatingOptions = { placement: 'top' as const, offset: 8, flip: true, shift: { padding: 8 } };

const imageFiles = (list: FileList | null | undefined) => Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));

// --- Editor ---------------------------------------------------------------------------------------

export function RichTextEditor({ initialJson, onChange, placeholder = 'Start writing…', compact = false }: RichTextEditorProps) {
  const [initialHtml] = useState(() => editorJsToEditorHtml(initialJson));
  const [mediaOpen, setMediaOpen] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState(false);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  /** The "/" the user dismissed with Esc; the menu stays closed for it. */
  const dismissedSlash = useRef<number | null>(null);

  // Saving: the parent gets Editor.js JSON, HTML and text, at most every 150 ms and on blur / unmount.
  const onChangeRef = useRef(onChange);
  useLayoutEffect(() => {
    onChangeRef.current = onChange;
  });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const flush = () => {
    if (!saveTimer.current) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed) return;
    const data = tiptapToEditorJs(ed.getJSON());
    onChangeRef.current(editorJsToHtml(data), data, editorJsToText(data));
  };
  const flushRef = useRef(flush);
  useLayoutEffect(() => {
    flushRef.current = flush;
  });
  const scheduleSave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    // saveTimer stays set until flush runs, which is how flush knows a save is pending.
    saveTimer.current = setTimeout(() => flushRef.current(), 150);
  };

  const detectSlash = (ed: Editor) => {
    const { selection } = ed.state;
    const $from = selection.$from;
    if (!selection.empty || !$from.parent.isTextblock || $from.parent.type.name === 'codeBlock') {
      setSlash(null);
      return;
    }
    const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 40), $from.parentOffset, undefined, '￼');
    const match = /(?:^|\s)\/([a-z0-9-]*)$/i.exec(before);
    if (!match) {
      dismissedSlash.current = null;
      setSlash(null);
      return;
    }
    const from = $from.pos - match[1].length - 1;
    if (dismissedSlash.current === from) return;
    const at = ed.view.coordsAtPos(from);
    setSlash((prev) => ({
      from,
      to: $from.pos,
      query: match[1],
      index: prev && prev.from === from && prev.query === match[1] ? prev.index : 0,
      left: at.left,
      top: at.top,
      bottom: at.bottom,
    }));
  };

  const insertImageFiles = (ed: Editor, files: File[]) => {
    if (!files.length) return;
    setUploadError(false);
    setUploading((n) => n + files.length);
    for (const file of files) {
      void uploadImage(file).then((url) => {
        setUploading((n) => n - 1);
        if (!url) {
          setUploadError(true);
          return;
        }
        if (!ed.isDestroyed) ed.chain().focus().insertContent({ type: 'cmsImage', attrs: { src: url, alt: '', caption: '' } }).run();
      });
    }
  };

  // Key handling that needs the latest React state (the "/" menu and Ctrl+K).
  const keyHandler = useRef<(e: KeyboardEvent) => boolean>(() => false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        blockquote: false,
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        // No target / rel added to links: the website decides how links open.
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https', HTMLAttributes: { target: null, rel: null } },
      }),
      QuoteWithCaption,
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: false } }),
      CmsImage,
      RawHtml,
      LegacyBlock,
      Placeholder.configure({
        placeholder: ({ editor: e, node }) => {
          if (e.isEmpty) return placeholder;
          if (node.type.name === 'paragraph') return 'Type / for headings, lists, tables and images';
          if (node.type.name === 'heading') return 'Heading';
          return '';
        },
      }),
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        class: `cms-rte focus:outline-none ${compact ? 'min-h-[160px]' : 'min-h-[360px]'}`,
        'aria-label': 'Content',
        role: 'textbox',
        'aria-multiline': 'true',
      },
      handleKeyDown: (_view, event) => keyHandler.current(event),
      handlePaste: (_view, event) => {
        const files = imageFiles(event.clipboardData?.files);
        if (!files.length || !editorRef.current) return false;
        insertImageFiles(editorRef.current, files);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (moved) return false;
        const files = imageFiles((event as DragEvent).dataTransfer?.files);
        if (!files.length || !editorRef.current) return false;
        event.preventDefault();
        insertImageFiles(editorRef.current, files);
        return true;
      },
    },
    onCreate: ({ editor: ed }) => {
      editorRef.current = ed;
    },
    onUpdate: ({ editor: ed }) => {
      scheduleSave();
      detectSlash(ed);
    },
    onSelectionUpdate: ({ editor: ed }) => detectSlash(ed),
    onBlur: () => {
      flushRef.current();
      setSlash(null);
    },
  });

  // Save what is pending when the editor goes away (closing a panel right after typing).
  useEffect(() => () => flushRef.current(), []);

  const slashItems = slash ? filterSlash(slash.query) : [];

  const runSlash = (item: SlashItem) => {
    if (!editor || !slash) return;
    editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run();
    setSlash(null);
    const action = item.run(editor);
    if (action === 'media') setMediaOpen(true);
    if (action === 'upload') fileInput.current?.click();
  };

  const openLink = () => {
    if (!editor) return;
    setLinkValue(String(editor.getAttributes('link').href ?? ''));
    setLinkOpen(true);
  };
  const applyLink = () => {
    if (!editor) return;
    const href = normalizeHref(linkValue);
    const chain = editor.chain().focus().extendMarkRange('link');
    if (href) chain.setLink({ href }).run();
    else chain.unsetLink().run();
    setLinkOpen(false);
  };

  useLayoutEffect(() => {
    keyHandler.current = (event: KeyboardEvent) => {
      if (slash && slashItems.length) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          const step = event.key === 'ArrowDown' ? 1 : -1;
          setSlash({ ...slash, index: (slash.index + step + slashItems.length) % slashItems.length });
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          runSlash(slashItems[Math.min(slash.index, slashItems.length - 1)]);
          return true;
        }
        if (event.key === 'Escape') {
          dismissedSlash.current = slash.from;
          setSlash(null);
          return true;
        }
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        if (editor && !editor.state.selection.empty) openLink();
        return true;
      }
      return false;
    };
  });

  // The "/" menu is placed at the cursor; close it if the page scrolls under it.
  useEffect(() => {
    if (!slash) return;
    const close = () => setSlash(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [slash]);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            underline: e.isActive('underline'),
            strike: e.isActive('strike'),
            code: e.isActive('code'),
            link: e.isActive('link'),
            block: currentBlock(e),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });

  const mark = (on: boolean | undefined) => `${barButton} ${on ? barButtonOn : ''}`;

  return (
    <div className={`flex h-full flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-xs ${compact ? 'min-h-[200px]' : 'min-h-[450px]'}`}>
      {/* Compact editors grow with their text (the panel scrolls); full editors scroll inside. */}
      <div className={`relative flex-1 ${compact ? 'px-4 py-3' : 'overflow-y-auto px-12 py-10'}`}>
        <EditorContent editor={editor} />

        {editor && (
          <>
            {/* Formatting, shown over selected text */}
            <BubbleMenu
              editor={editor}
              pluginKey={FORMAT_BAR}
              shouldShow={({ editor: e, state: s, from, to }) => {
                if (!e.isEditable || from === to || s.selection instanceof NodeSelection || e.isActive('codeBlock')) return false;
                return s.doc.textBetween(from, to, ' ').trim().length > 0;
              }}
              options={{ ...floatingOptions, onHide: () => setLinkOpen(false) }}
              className="z-50 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
            >
              {linkOpen ? (
                <form
                  className="flex items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    applyLink();
                  }}
                >
                  <Link2 className="ml-1 h-4 w-4 text-slate-400" aria-hidden />
                  <input
                    autoFocus
                    value={linkValue}
                    onChange={(e) => setLinkValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setLinkOpen(false);
                        editor.commands.focus();
                      }
                    }}
                    placeholder="Paste or type a link"
                    aria-label="Link address"
                    className="w-64 rounded-md border border-slate-200 px-2 py-1 text-xs focus:border-brand-500 focus:outline-none"
                  />
                  <button type="submit" aria-label="Apply link" title="Apply (Enter)" className={barButton}>
                    <Check className="h-4 w-4" aria-hidden />
                  </button>
                  {state?.link && (
                    <button
                      type="button"
                      aria-label="Remove link"
                      title="Remove link"
                      onClick={() => {
                        editor.chain().focus().extendMarkRange('link').unsetLink().run();
                        setLinkOpen(false);
                      }}
                      className={barButton}
                    >
                      <Unlink className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </form>
              ) : (
                <>
                  <select
                    aria-label="Turn into"
                    title="Turn into"
                    value={state?.block ?? 'p'}
                    onChange={(e) => turnInto(editor, e.target.value as BlockKind)}
                    className={`h-7 cursor-pointer rounded-md px-1 text-xs text-slate-700 hover:bg-slate-100 ${focusRing}`}
                  >
                    <option value="p">Text</option>
                    {state?.block === 'h1' && <option value="h1">Heading 1</option>}
                    <option value="h2">Heading 2</option>
                    <option value="h3">Heading 3</option>
                    <option value="h4">Heading 4</option>
                    {(state?.block === 'h5' || state?.block === 'h6') && <option value={state.block}>Heading {state.block[1]}</option>}
                    <option value="bullet">Bulleted list</option>
                    <option value="numbered">Numbered list</option>
                    <option value="checklist">Checklist</option>
                    <option value="quote">Quote</option>
                    <option value="code">Code</option>
                  </select>
                  {divider}
                  <button type="button" aria-label="Bold" aria-pressed={state?.bold} title="Bold (Ctrl+B)" onClick={() => editor.chain().focus().toggleBold().run()} className={mark(state?.bold)}>
                    <Bold className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" aria-label="Italic" aria-pressed={state?.italic} title="Italic (Ctrl+I)" onClick={() => editor.chain().focus().toggleItalic().run()} className={mark(state?.italic)}>
                    <Italic className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" aria-label="Underline" aria-pressed={state?.underline} title="Underline (Ctrl+U)" onClick={() => editor.chain().focus().toggleUnderline().run()} className={mark(state?.underline)}>
                    <Underline className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" aria-label="Strikethrough" aria-pressed={state?.strike} title="Strikethrough (Ctrl+Shift+S)" onClick={() => editor.chain().focus().toggleStrike().run()} className={mark(state?.strike)}>
                    <Strikethrough className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" aria-label="Inline code" aria-pressed={state?.code} title="Inline code (Ctrl+E)" onClick={() => editor.chain().focus().toggleCode().run()} className={mark(state?.code)}>
                    <Code className="h-4 w-4" aria-hidden />
                  </button>
                  {divider}
                  <button type="button" aria-label="Link" aria-pressed={state?.link} title="Link (Ctrl+K)" onClick={openLink} className={mark(state?.link)}>
                    <Link2 className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" aria-label="Clear formatting" title="Clear formatting" onClick={() => editor.chain().focus().unsetAllMarks().run()} className={barButton}>
                    <RemoveFormatting className="h-4 w-4" aria-hidden />
                  </button>
                </>
              )}
            </BubbleMenu>

            {/* Table tools, shown while the cursor is in a table */}
            <BubbleMenu
              editor={editor}
              pluginKey={TABLE_BAR}
              shouldShow={({ editor: e, state: s }) => e.isEditable && s.selection.empty && e.isActive('table')}
              options={floatingOptions}
              className="z-50 flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1 text-xs shadow-lg"
            >
              <button type="button" className={barButton} onClick={() => editor.chain().focus().addRowBefore().run()}>
                <Plus className="h-3.5 w-3.5" aria-hidden /> Row above
              </button>
              <button type="button" className={barButton} onClick={() => editor.chain().focus().addRowAfter().run()}>
                <Plus className="h-3.5 w-3.5" aria-hidden /> Row below
              </button>
              <button type="button" className={barButton} onClick={() => editor.chain().focus().addColumnBefore().run()}>
                <Plus className="h-3.5 w-3.5" aria-hidden /> Column left
              </button>
              <button type="button" className={barButton} onClick={() => editor.chain().focus().addColumnAfter().run()}>
                <Plus className="h-3.5 w-3.5" aria-hidden /> Column right
              </button>
              {divider}
              <button type="button" className={barButton} onClick={() => editor.chain().focus().toggleHeaderRow().run()}>
                Header row
              </button>
              {divider}
              <button type="button" className={`${barButton} hover:bg-rose-50 hover:text-rose-700`} onClick={() => editor.chain().focus().deleteRow().run()}>
                Delete row
              </button>
              <button type="button" className={`${barButton} hover:bg-rose-50 hover:text-rose-700`} onClick={() => editor.chain().focus().deleteColumn().run()}>
                Delete column
              </button>
              <button type="button" className={`${barButton} hover:bg-rose-50 hover:text-rose-700`} onClick={() => editor.chain().focus().deleteTable().run()}>
                Delete table
              </button>
            </BubbleMenu>
          </>
        )}
      </div>

      {/* "/" menu at the cursor */}
      {slash && slashItems.length > 0 && (
        <SlashMenu
          slash={slash}
          items={slashItems}
          onPick={runSlash}
          onHover={(index) => setSlash((s) => (s ? { ...s, index } : s))}
        />
      )}

      {/* Footer: where things are, and undo / redo for mouse users */}
      <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">
        <button
          type="button"
          onClick={() => editor?.chain().focus().insertContent('/').run()}
          className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 ${focusRing}`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Insert
        </button>
        <span className="min-w-0 flex-1 truncate">
          {uploading > 0
            ? `Uploading ${uploading} image${uploading > 1 ? 's' : ''}…`
            : uploadError
              ? 'An image could not be uploaded. Try again, or pick it from the media library.'
              : 'Select text to format it. Type / to insert. Ctrl+Z undoes.'}
        </span>
        <button
          type="button"
          disabled={!state?.canUndo}
          onClick={() => editor?.chain().focus().undo().run()}
          title="Undo (Ctrl+Z)"
          className={`cursor-pointer rounded-md px-1.5 py-1 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!state?.canRedo}
          onClick={() => editor?.chain().focus().redo().run()}
          title="Redo (Ctrl+Shift+Z or Ctrl+Y)"
          className={`cursor-pointer rounded-md px-1.5 py-1 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
        >
          Redo
        </button>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (editor) insertImageFiles(editor, imageFiles(e.target.files));
          e.target.value = '';
        }}
      />

      <MediaPicker
        isOpen={mediaOpen}
        onClose={() => setMediaOpen(false)}
        onSelect={(url: string, alt: string) => {
          editor?.chain().focus().insertContent({ type: 'cmsImage', attrs: { src: url, alt: alt || '', caption: '' } }).run();
          setMediaOpen(false);
        }}
        title="Insert image"
      />
    </div>
  );
}

function SlashMenu({
  slash,
  items,
  onPick,
  onHover,
}: {
  slash: SlashState;
  items: SlashItem[];
  onPick: (item: SlashItem) => void;
  onHover: (index: number) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const active = Math.min(slash.index, items.length - 1);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  // Below the cursor, or above it when there is no room.
  const MENU_H = 320;
  const below = typeof window === 'undefined' || slash.bottom + MENU_H + 8 < window.innerHeight;
  const style: React.CSSProperties = {
    position: 'fixed',
    left: Math.max(8, Math.min(slash.left, (typeof window === 'undefined' ? 9999 : window.innerWidth) - 296)),
    ...(below ? { top: slash.bottom + 6 } : { bottom: (typeof window === 'undefined' ? 0 : window.innerHeight) - slash.top + 6 }),
  };

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Insert"
      style={{ ...style, maxHeight: MENU_H }}
      // Keep the editor focused while picking with the mouse.
      onMouseDown={(e) => e.preventDefault()}
      className="z-[200] w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-xl"
    >
      {items.map((item, i) => {
        const header = i === 0 || items[i - 1].group !== item.group ? item.group : null;
        const Icon = item.icon;
        return (
          <React.Fragment key={item.id}>
            {header && <p className="px-2 pb-1 pt-2 text-[11px] text-slate-400">{header}</p>}
            <button
              type="button"
              role="option"
              aria-selected={i === active}
              data-index={i}
              onMouseEnter={() => onHover(i)}
              onClick={() => onPick(item)}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left ${i === active ? 'bg-slate-100' : ''}`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600">
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-slate-800">{item.label}</span>
                <span className="block truncate text-[11px] text-slate-400">{item.hint}</span>
              </span>
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
}

export default RichTextEditor;
