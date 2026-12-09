'use client';

import React, { useEffect } from 'react';
import {
  ExternalLink,
  X,
  BookOpen,
  Cpu,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import { EnrichedCodexEntry } from '@/lib/codex-engine';
import PaperSignalsBar from './PaperSignalsBar';
import MathFormula from './MathFormula';

interface CodexDetailModalProps {
  entry: EnrichedCodexEntry | null;
  onClose: () => void;
  onSelectRelated: (id: string) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  FOUNDATIONS: 'Foundations',
  ARCHITECTURES: 'Architectures',
  TRAINING_ALIGNMENT: 'Training & Alignment',
  INFERENCE_SYSTEMS: 'Inference & Systems',
  FRONTIER_REASONING: 'Frontier Reasoning',
};

export default function CodexDetailModal({
  entry,
  onClose,
  onSelectRelated,
}: CodexDetailModalProps) {
  useEffect(() => {
    if (!entry) return;
    const prevOverflow = document.body.style.overflow;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [entry, onClose]);

  if (!entry) return null;

  const levelBadge = {
    BEGINNER:
      'bg-[#E2F5E9] dark:bg-[#1B422A]/85 text-[#2C734B] dark:text-[#72C8A4] border-[#2C734B]/22',
    INTERMEDIATE:
      'bg-[#E2F4FA] dark:bg-[#163442]/85 text-[#297B9F] dark:text-[#58B4D4] border-[#297B9F]/22',
    FRONTIER:
      'bg-[#FDF5E5] dark:bg-[#3A2B14]/80 text-[#8E540E] dark:text-[#E5B24C] border-[#C47A1E]/25',
  }[entry.level];

  const categoryLabel =
    CATEGORY_LABELS[entry.category] ||
    entry.category
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-[#0B1B13]/45 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[94dvh] sm:max-h-[92vh] overflow-hidden flex flex-col veld-glass-strong rounded-t-[24px] rounded-b-none sm:rounded-[22px] text-[#14261B] dark:text-[#EAF6EC] select-text animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar (fixed inside rounded frame — zero corner clipping artifact) */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-8 pt-4 sm:pt-5 pb-3.5 sm:pb-4 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15] gap-2.5">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
            <span className="veld-chip py-0.5 px-2.5 text-[11px] pointer-events-none">
              {categoryLabel}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-[8px] border text-[11px] font-semibold ${levelBadge}`}
            >
              {entry.level.charAt(0) + entry.level.slice(1).toLowerCase()}
            </span>
            {entry.acronym && (
              <span className="font-mono text-[12px] text-[#647C6D] dark:text-[#8CB89C] hidden sm:inline">
                · {entry.acronym}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="veld-btn veld-btn-sm min-h-[40px] sm:min-h-[32px] px-3 shrink-0"
            aria-label="Close specification"
          >
            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span>Close</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden veld-scroll px-4 sm:px-8 pb-7 break-words">

        {/* Title & Summary */}
        <div className="pt-5 sm:pt-6 pb-2">
          <h1 className="text-xl sm:text-3xl font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC] leading-tight break-words">
            {entry.title}
          </h1>
          <p className="mt-2.5 sm:mt-3 text-[14.5px] sm:text-[15px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed max-w-3xl">
            {entry.summary}
          </p>
        </div>

        {/* Mathematical Blueprint (Clean Frosted White in Light Mode) */}
        {entry.mathematics && (
          <div className="veld-instrument my-5 sm:my-6 p-4 sm:p-6 min-w-0 max-w-full overflow-hidden">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4D6B59] dark:text-[#8CB89C] pb-3 mb-3 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
              <Cpu className="w-3.5 h-3.5 text-[#2C734B] dark:text-[#5CC486] shrink-0" />
              <span>Mathematical Formulation</span>
            </div>
            <div className="py-2.5 text-center overflow-x-auto max-w-full veld-scroll text-[14px] sm:text-lg text-[#14261B] dark:text-[#EAF6EC] [&_.katex]:text-[#14261B] dark:[&_.katex]:text-[#EAF6EC] [&_.katex-display]:my-1">
              <MathFormula formula={entry.mathematics.formula} />
            </div>
            <p className="mt-3 pt-3 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.12] text-[13px] text-[#3D5546] dark:text-[#B7D3BF] leading-relaxed">
              {entry.mathematics.explanation}
            </p>
          </div>
        )}

        {/* Technical Deep Dive */}
        <div className="my-6 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
            <span className="veld-eyebrow">Technical Mechanics</span>
            <div className="h-px flex-1 bg-[#163E26]/[0.09] dark:bg-[#8ED29E]/[0.15]" />
          </div>
          <p className="text-[14.5px] leading-[1.7] text-[#1D3426] dark:text-[#DCECE0]">
            {entry.technicalDeepDive}
          </p>
        </div>

        {/* Core Principles */}
        <div className="veld-well my-6 p-5">
          <span className="veld-eyebrow block mb-3">Core Principles</span>
          <ul className="space-y-2 text-[13.5px] text-[#284031] dark:text-[#C4DEC9] leading-relaxed">
            {entry.keyTakeaways.map((takeaway, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2F6140] dark:bg-[#5CC486] mt-2 shrink-0" />
                <span>{takeaway}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Trade-offs Grid (Advantages vs Limitations) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-6">
          <div className="rounded-[14px] p-4 sm:p-5 border border-[#2C734B]/22 bg-[#E2F5E9]/65 dark:bg-[#163423]/65">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#2C734B] dark:text-[#72C8A4] mb-2.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Key Advantages</span>
            </div>
            <ul className="space-y-1.5 text-[13px] text-[#1D3426] dark:text-[#D1E8D7] leading-relaxed">
              {entry.tradeoffs.advantages.map((adv, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-[#2C734B] dark:text-[#5CC486] font-mono font-bold">+</span>
                  <span>{adv}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[14px] p-4 sm:p-5 border border-[#C24B30]/22 bg-[#FDF1EC]/75 dark:bg-[#341E19]/65">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#96341E] dark:text-[#E67658] mb-2.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Limitations &amp; Trade-offs</span>
            </div>
            <ul className="space-y-1.5 text-[13px] text-[#2E221D] dark:text-[#EBD5CD] leading-relaxed">
              {entry.tradeoffs.limitations.map((lim, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-[#C24B30] dark:text-[#E67658] font-mono font-bold">−</span>
                  <span>{lim}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Canonical Landmark Paper */}
        {entry.canonicalPaper && (
          <div className="veld-well my-6 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13]">
              <span className="veld-eyebrow flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
                <span>Canonical Paper</span>
              </span>
              <a
                href={entry.canonicalPaper.url}
                target="_blank"
                rel="noopener noreferrer"
                className="veld-btn veld-btn-sm"
              >
                <span>Open arXiv</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div>
              <h4 className="text-[15.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC] leading-snug">
                {entry.canonicalPaper.title}
              </h4>
              <p className="text-[12.5px] text-[#4D6B59] dark:text-[#8CB89C] mt-1 tabular-nums">
                {entry.canonicalPaper.authors} ({entry.canonicalPaper.year})
              </p>

              {entry.canonicalPaper.arxivId && (
                <div className="mt-3">
                  <PaperSignalsBar arxivId={entry.canonicalPaper.arxivId} />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Live Mentions in LatentSpace Dispatches */}
        {entry.recentMentions.length > 0 && (
          <div className="veld-well my-6 p-5">
            <span className="veld-eyebrow block mb-2.5 tabular-nums">
              Mentioned in {entry.mentionsCount} Dispatches
            </span>
            <div className="divide-y divide-[#163E26]/[0.08] dark:divide-[#8ED29E]/[0.12]">
              {entry.recentMentions.map((art) => (
                <div key={art.id} className="py-2.5 flex items-center justify-between gap-3">
                  <a
                    href={art.canonicalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[13.5px] font-medium text-[#14261B] dark:text-[#EAF6EC] hover:text-[#1F5134] dark:hover:text-[#72C8A4] hover:underline line-clamp-1"
                  >
                    {art.title}
                  </a>
                  <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C] shrink-0">
                    {art.sourceName}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Related Concepts */}
        {entry.relatedIds.length > 0 && (
          <div className="pt-4 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15]">
            <span className="veld-eyebrow block mb-2.5">Related Concepts</span>
            <div className="flex flex-wrap gap-2">
              {entry.relatedIds.map((relId) => (
                <button
                  key={relId}
                  type="button"
                  onClick={() => onSelectRelated(relId)}
                  className="veld-chip"
                >
                  <span className="capitalize">{relId.replace(/-/g, ' ')}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              ))}
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
