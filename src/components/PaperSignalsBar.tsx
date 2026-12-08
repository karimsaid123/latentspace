'use client';

import React, { useEffect, useState } from 'react';
import type { PaperSignals } from '@/lib/paper-signals';

interface PaperSignalsBarProps {
  arxivId?: string;
}

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}

const badgeClass =
  'inline-flex items-center gap-1.5 rounded-[8px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.18] bg-[#F0F8F1]/80 dark:bg-[#132B1F]/75 px-2.5 py-1 font-mono tabular-nums text-[11px] font-medium text-[#2B4736] dark:text-[#CBEAD3] whitespace-nowrap';
const linkClass = `${badgeClass} hover:border-[#2F6140]/35 dark:hover:border-[#72C8A4]/40 hover:bg-[#DFF0E4]/85 dark:hover:bg-[#1B422A]/85 transition-colors`;

/**
 * Community & citation credibility badges for research papers:
 * Hugging Face upvotes, linked GitHub code, linked models/datasets, and citation counts.
 */
export default function PaperSignalsBar({ arxivId }: PaperSignalsBarProps) {
  const [signals, setSignals] = useState<PaperSignals | null>(null);

  useEffect(() => {
    setSignals(null);
    if (!arxivId) return;
    const controller = new AbortController();
    fetch(`/api/paper-signals?arxivId=${encodeURIComponent(arxivId)}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PaperSignals | null) => {
        if (data && !controller.signal.aborted) setSignals(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [arxivId]);

  if (!signals) return null;

  const badges: React.ReactNode[] = [];

  if (signals.hfUpvotes !== null && signals.hfUrl) {
    badges.push(
      <a
        key="hf"
        href={signals.hfUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
        title="Hugging Face community upvotes"
      >
        <span className="text-[#C47A1E] dark:text-[#E5B24C]">▲</span> {formatCount(signals.hfUpvotes)}{' '}
        HF upvotes
      </a>
    );
  }
  if (signals.citations !== null && signals.citations > 0) {
    badges.push(
      <span key="cit" className={badgeClass} title="Citation count (OpenAlex / Semantic Scholar)">
        Cited by {formatCount(signals.citations)}
        {signals.influentialCitations
          ? ` · ${formatCount(signals.influentialCitations)} influential`
          : ''}
      </span>
    );
  }
  if (signals.githubRepo) {
    badges.push(
      <a
        key="gh"
        href={signals.githubRepo}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
        title="Official code repository"
      >
        {'</>'} Code{signals.githubStars ? ` · ${formatCount(signals.githubStars)} ★` : ''} ↗
      </a>
    );
  }
  if (signals.linkedModels) {
    badges.push(
      <span key="models" className={badgeClass} title="Models on Hugging Face citing this paper">
        {formatCount(signals.linkedModels)} models
      </span>
    );
  }
  if (signals.linkedDatasets) {
    badges.push(
      <span key="datasets" className={badgeClass} title="Datasets on Hugging Face citing this paper">
        {formatCount(signals.linkedDatasets)} datasets
      </span>
    );
  }

  if (badges.length === 0 && !signals.s2Tldr) return null;

  return (
    <div className="space-y-2.5">
      {badges.length > 0 && <div className="flex flex-wrap items-center gap-1.5">{badges}</div>}
      {signals.s2Tldr && (
        <p className="text-[12.5px] leading-relaxed text-[#4D6B59] dark:text-[#8CB89C]">
          <span className="font-semibold text-[#1F5134] dark:text-[#CBEAD3]">
            Semantic Scholar TLDR:
          </span>{' '}
          {signals.s2Tldr}
        </p>
      )}
    </div>
  );
}
