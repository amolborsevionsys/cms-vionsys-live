'use client';

import React from 'react';
import {
  ContentStatusBadge,
  ContentTable,
  type ContentColumn,
  type ContentRow,
  type ContentStatus,
} from '../content-list/ContentTable';
import { getCaseStudyLiveUrl } from '@/lib/frontend-urls';
import { formatDate } from '@/lib/format-date';

export interface CaseStudyListItem {
  id: string;
  title: string;
  /** Missing in /case-studies/summary for now; without it the row links to the CMS preview. */
  slug?: string | null;
  clientName: string;
  /** Missing in /case-studies/summary for now (the column is hidden when no row has it). */
  industry?: string | null;
  /** DRAFT, PUBLISHED or ARCHIVED from the API; older data without it falls back to publishedAt. */
  status?: string;
  publishedAt?: string | Date | null;
  updatedAt: string | Date;
  /** Missing in /case-studies/summary for now (the column is hidden when no row has it). */
  metricCount?: number | null;
}

type CaseStudyRow = ContentRow & {
  clientName: string;
  industry: string | null;
  metricCount: number | null;
  updatedAt: string | Date;
};

const columns: ContentColumn<CaseStudyRow>[] = [
  { key: 'status', header: 'Status', cell: (row) => <ContentStatusBadge status={row.status} /> },
  {
    key: 'client',
    header: 'Client',
    className: 'hidden lg:table-cell',
    wrap: true,
    cell: (row) => row.clientName || <span className="text-slate-400">Not set</span>,
  },
  {
    key: 'industry',
    header: 'Industry',
    className: 'hidden xl:table-cell',
    cell: (row) => row.industry || <span className="text-slate-400">Not set</span>,
  },
  {
    key: 'metrics',
    header: 'Result metrics',
    className: 'hidden xl:table-cell',
    cell: (row) => row.metricCount,
  },
  {
    key: 'updated',
    header: 'Last updated',
    className: 'hidden md:table-cell whitespace-nowrap',
    cell: (row) => formatDate(row.updatedAt),
  },
];

interface CaseStudyListTableProps {
  caseStudies: CaseStudyListItem[];
  initialStatus?: ContentStatus | 'ALL';
}

export function CaseStudyListTable({ caseStudies, initialStatus }: CaseStudyListTableProps) {
  // The summary API has no industry or metric count yet: hide those columns instead of "Not set" everywhere.
  const hasIndustry = caseStudies.some((cs) => cs.industry != null);
  const hasMetrics = caseStudies.some((cs) => cs.metricCount != null);
  const visibleColumns = columns.filter(
    (c) => (c.key !== 'industry' || hasIndustry) && (c.key !== 'metrics' || hasMetrics)
  );
  const rows: CaseStudyRow[] = caseStudies.map((cs) => {
    const status = (cs.status ?? (cs.publishedAt != null ? 'PUBLISHED' : 'DRAFT')) as ContentStatus;
    const isLive = status === 'PUBLISHED' && Boolean(cs.slug);
    return {
      id: cs.id,
      title: cs.title,
      status,
      searchText: `${cs.title} ${cs.slug ?? ''} ${cs.clientName ?? ''} ${cs.industry ?? ''}`.toLowerCase(),
      editHref: `/case-studies/${cs.id}/edit`,
      view: isLive
        ? { href: getCaseStudyLiveUrl(cs.slug!), label: 'View on vionsys.com', external: true }
        : // Website previews need API preview tokens (not available yet); the CMS preview page works.
          { href: `/case-studies/${cs.id}/preview`, label: 'Preview', external: true },
      clientName: cs.clientName,
      industry: cs.industry ?? null,
      metricCount: cs.metricCount ?? null,
      updatedAt: cs.updatedAt,
    };
  });

  return (
    <ContentTable
      rows={rows}
      columns={visibleColumns}
      noun={{ one: 'case study', many: 'case studies' }}
      newHref="/case-studies/new"
      newLabel="New case study"
      deleteEndpoint={(id) => `/api/cms/case-studies/${id}`}
      initialStatus={initialStatus}
    />
  );
}

export default CaseStudyListTable;
