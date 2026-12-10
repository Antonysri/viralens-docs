"use client";

import { ExternalLink, FileText } from "lucide-react";
import type { CitationItem } from "@/lib/api";

interface SourceCardProps {
  citation: CitationItem;
  index: number;
}

export function SourceCard({ citation, index }: SourceCardProps) {
  const pdfUrl = `/api/documents/${citation.documentId}/file#page=${citation.page}`;

  return (
    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-slate-300 hover:bg-white sm:p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-blue-100 px-1.5 font-mono text-[11px] font-semibold text-blue-800">
              S{index + 1}
            </span>
            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="truncate text-xs font-semibold text-slate-900" title={citation.documentName}>
              {citation.documentName}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
              v{citation.versionNumber}
            </span>
            <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
              p.{citation.page}
            </span>
          </div>
        </div>

        <blockquote className="mt-2.5 border-l-2 border-blue-400 pl-3 font-mono text-xs leading-relaxed break-words text-slate-700">
          &ldquo;{citation.quote}&rdquo;
        </blockquote>
      </div>

      <div className="mt-2.5 flex justify-end">
        <a
          href={pdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline"
        >
          Open PDF
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}
