import {
  BarChart3,
  Code2,
  HelpCircle,
  Info,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  Megaphone,
  MessageSquareQuote,
  Quote,
  type LucideIcon,
} from 'lucide-react';
import { editorJsToHtml, type EditorJsData } from '@/lib/editorjs-parser';
import { createBlock } from '@/features/case-studies/layout/layout.utils';
import type { Block, BlockType, TextData } from '@/features/case-studies/layout/layout.types';
import { CONTENT_BLOCKS } from '../editor/content-blocks';

/**
 * Extra kinds of content in the builder's Add menu. Each one is a normal text block that starts with
 * that content (a list, a quote, a ready-made FAQ section…), so it is stored and published exactly like
 * any text block and the website needs no changes. It opens for editing straight away.
 */
export type TextPresetId =
  | 'bullets'
  | 'numbers'
  | 'checklist'
  | 'quote'
  | 'code'
  | 'faq'
  | 'stats'
  | 'cta'
  | 'testimonial'
  | 'callout'
  | 'takeaways';

export interface TextPreset {
  id: TextPresetId;
  label: string;
  description: string;
  icon: LucideIcon;
  group: 'text' | 'section';
  blocks: EditorJsData['blocks'];
}

const emptyList = (style: 'unordered' | 'ordered' | 'checklist') => [
  {
    type: 'list',
    data: {
      style,
      meta: {},
      items: [{ content: '', meta: style === 'checklist' ? { checked: false } : {}, items: [] }],
    },
  },
];
const raw = (key: keyof typeof CONTENT_BLOCKS) => [{ type: 'raw', data: { html: CONTENT_BLOCKS[key] } }];

export const TEXT_PRESETS: TextPreset[] = [
  { id: 'bullets', label: 'Bulleted list', description: 'A list with bullet points', icon: List, group: 'text', blocks: emptyList('unordered') },
  { id: 'numbers', label: 'Numbered list', description: 'Steps or a ranked list', icon: ListOrdered, group: 'text', blocks: emptyList('ordered') },
  { id: 'checklist', label: 'Checklist', description: 'A list with tick boxes', icon: ListChecks, group: 'text', blocks: emptyList('checklist') },
  { id: 'quote', label: 'Quote', description: 'A highlighted quotation', icon: Quote, group: 'text', blocks: [{ type: 'quote', data: { text: '', caption: '' } }] },
  { id: 'code', label: 'Code', description: 'A code snippet', icon: Code2, group: 'text', blocks: [{ type: 'code', data: { code: '' } }] },
  { id: 'faq', label: 'FAQ box', description: 'Questions and answers, ready to edit', icon: HelpCircle, group: 'section', blocks: raw('faq') },
  { id: 'stats', label: 'Key numbers', description: 'Big numbers with labels', icon: BarChart3, group: 'section', blocks: raw('stats') },
  { id: 'cta', label: 'Call-to-action box', description: 'A coloured box with a button', icon: Megaphone, group: 'section', blocks: raw('cta') },
  { id: 'testimonial', label: 'Quote card', description: 'A client quote with name and role', icon: MessageSquareQuote, group: 'section', blocks: raw('testimonial') },
  { id: 'callout', label: 'Info box', description: 'A note, such as an NDA notice', icon: Info, group: 'section', blocks: raw('callout') },
  { id: 'takeaways', label: 'Key takeaways', description: 'A short summary list', icon: Lightbulb, group: 'section', blocks: raw('key_takeaways') },
];

export function presetTextData(id: TextPresetId): TextData {
  const preset = TEXT_PRESETS.find((p) => p.id === id);
  const json: EditorJsData = { time: Date.now(), blocks: preset ? structuredClone(preset.blocks) : [], version: '2.31.0' };
  return { html: editorJsToHtml(json), json };
}

/** What the toolbox hands to the canvas when a tool is clicked or dropped. */
export interface ToolSpec {
  type: BlockType;
  preset?: TextPresetId;
}

export function blockForTool(tool: ToolSpec): Block {
  const block = createBlock(tool.type);
  if (tool.preset && block.type === 'text') return { ...block, data: presetTextData(tool.preset) };
  return block;
}
