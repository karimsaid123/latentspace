'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Article, AISummary } from '@/types';
import { ExternalLink, Share2, Bookmark, BookmarkCheck, X, FileText } from 'lucide-react';
import ArticleShareModal from './ArticleShareModal';
import { getCompanyBrand, CompanyLogo } from './CompanyBrand';
import PaperSignalsBar from './PaperSignalsBar';

interface EditorialModalProps {
  article: Article | null;
  onClose: () => void;
  isBookmarked?: boolean;
  onToggleBookmark?: (id: string) => void;
  onSummaryEnriched?: (articleId: string, summary: AISummary) => void;
}

const emptySubscribe = () => () => {};

function toSafeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function renderKeyPointText(point: string): React.ReactNode {
  const cleaned = point.trim();
  // Match "**Lead Label:** rest" or "**Lead Label** — rest" safely in React without innerHTML
  const boldPrefixMatch = cleaned.match(/^\*\*([^*]{2,80}?)\*\*:?\s*(.+)$/);
  if (boldPrefixMatch) {
    const label = boldPrefixMatch[1].replace(/:$/, '').trim();
    const rest = boldPrefixMatch[2].trim();
    return (
      <>
        <strong className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">{label}:</strong>{' '}
        <span>{rest}</span>
      </>
    );
  }
  return <span>{cleaned.replace(/\*\*/g, '')}</span>;
}

export default function EditorialModal({
  article,
  onClose,
  isBookmarked = false,
  onToggleBookmark,
  onSummaryEnriched,
}: EditorialModalProps) {
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [summary, setSummary] = useState<AISummary | undefined>(article?.aiSummary);
  const [isEnriching, setIsEnriching] = useState(false);
  const isMounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  useEffect(() => {
    if (!article) {
      setIsEnriching(false);
      return;
    }
    setSummary(article.aiSummary);

    const needsDeepSynthesis =
      article.aiSummary?.generatedWith !== 'gemini' ||
      (article.aiSummary?.summaryVersion || 0) < 2;

    if (needsDeepSynthesis) {
      const controller = new AbortController();
      const targetId = article.id;
      setIsEnriching(true);

      fetch('/api/summarize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-latentspace-client': '1',
        },
        body: JSON.stringify({ articleId: targetId }),
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!controller.signal.aborted && data?.success && data?.summary) {
            setSummary(data.summary);
            if (data.summary.generatedWith === 'gemini') {
              onSummaryEnriched?.(targetId, data.summary);
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsEnriching(false);
          }
        });

      return () => {
        controller.abort();
      };
    } else {
      setIsEnriching(false);
    }
  }, [article?.id, article?.aiSummary, onSummaryEnriched]);

  useEffect(() => {
    if (!article) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        if (isShareOpen) {
          setIsShareOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [article, onClose, isShareOpen]);

  if (!isMounted || !article) return null;

  const brand = getCompanyBrand(article.lab || article.source?.name);
  const safeArticleLink = toSafeExternalUrl(article.link);
  const safePdfUrl = toSafeExternalUrl(article.pdfUrl);
  const enrichedArticle: Article = summary ? { ...article, aiSummary: summary } : article;

  const rawSummaryBody = (summary?.tldr || article.contentSnippet || '').trim();
  const summaryParagraphs = rawSummaryBody
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-[#0B1B13]/45 backdrop-blur-md select-none animate-fade-in">
      <div
        className="fixed inset-0"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      />

      {/* Frosted Reader Sheet (native bottom sheet on mobile, centered card on desktop) */}
      <div className="relative w-full max-w-3xl max-h-[94dvh] sm:max-h-[92vh] flex flex-col veld-glass-strong rounded-t-[24px] rounded-b-none sm:rounded-[22px] text-[#14261B] dark:text-[#EAF6EC] z-10 overflow-hidden animate-modal-in">
        {/* Top Control Bar */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[12.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
              {article.source?.name || 'LatentSpace'}
            </span>
            {isEnriching ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[8px] bg-[#FDF5E5] dark:bg-[#3A2B14]/75 text-[#8E540E] dark:text-[#E5B24C] border border-[#C47A1E]/25 text-[11px] font-medium shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#C47A1E] dark:bg-[#E5B24C] animate-pulse" />
                <span className="hidden xs:inline">Extracting brief…</span>
              </span>
            ) : summary?.generatedWith === 'gemini' ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[8px] bg-[#E2F5E9] dark:bg-[#1B422A]/85 text-[#2C734B] dark:text-[#72C8A4] border border-[#2C734B]/22 text-[11px] font-medium shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2C734B] dark:bg-[#5CC486]" />
                <span>Verified</span>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleBookmark && (
              <button
                type="button"
                onClick={() => onToggleBookmark(article.id)}
                className="veld-btn-ghost min-h-[40px] sm:min-h-[32px] h-10 sm:h-8 px-2.5 text-[12px]"
                aria-label={isBookmarked ? 'Remove bookmark' : 'Save story'}
              >
                {isBookmarked ? (
                  <>
                    <BookmarkCheck className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
                    <span className="hidden sm:inline">Saved</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden sm:inline">Save</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsShareOpen(true)}
              className="veld-btn-ghost min-h-[40px] sm:min-h-[32px] h-10 sm:h-8 px-2.5 text-[12px]"
              aria-label="Share story"
            >
              <Share2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="veld-btn-ghost min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] h-10 w-10 sm:h-8 sm:w-8 p-0"
              aria-label="Close briefing"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Editorial Body */}
        <div className="flex-1 overflow-y-auto veld-scroll p-4 sm:p-7 md:p-9 space-y-6 sm:space-y-7 select-text break-words [overflow-wrap:anywhere]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <div
                className="w-5 h-5 rounded-[6px] border flex items-center justify-center p-0.5 shrink-0"
                style={{ backgroundColor: brand.bgTint, borderColor: brand.borderColor }}
              >
                <CompanyLogo brandId={brand.id} className="w-3 h-3" />
              </div>
              {article.lab && (
                <span className="font-semibold text-[#1F5134] dark:text-[#72C8A4]">
                  {article.lab}
                </span>
              )}
              {article.arxivId && (
                <span className="font-mono tabular-nums text-[11px] text-[#4D6B59] dark:text-[#8CB89C] px-2 py-0.5 rounded-[7px] bg-[#F0F8F1]/80 dark:bg-[#132B1F]/70 border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.16]">
                  {article.arxivId}
                </span>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl md:text-[30px] font-semibold tracking-[-0.028em] leading-[1.22] text-[#14261B] dark:text-[#EAF6EC] break-words [overflow-wrap:anywhere]">
              {article.title}
            </h2>

            {article.entryType === 'RESEARCH_PAPER' && article.arxivId && (
              <div className="pt-1">
                <PaperSignalsBar arxivId={article.arxivId} />
              </div>
            )}
          </div>

          {/* 01: Comprehensive Information-Dense Briefing */}
          <div className="space-y-3.5 sm:space-y-4">
            <div className="flex items-center gap-3">
              <span className="veld-eyebrow shrink-0">01 · Summary</span>
              <div className="h-px flex-1 bg-[#163E26]/[0.09] dark:bg-[#8ED29E]/[0.15]" />
            </div>

            <div className="space-y-4">
              {summaryParagraphs.map((paragraph, idx) => (
                <p
                  key={idx}
                  className="text-[15px] sm:text-[16.5px] leading-[1.7] text-[#1D3426] dark:text-[#DCECE0] font-normal antialiased break-words"
                >
                  {paragraph}
                </p>
              ))}
            </div>
          </div>

          {/* 02: High-Signal Factual Key Points */}
          {summary?.takeaways && summary.takeaways.length > 0 && (
            <div className="space-y-3.5 sm:space-y-4 pt-1">
              <div className="flex items-center gap-3">
                <span className="veld-eyebrow shrink-0">02 · Key Points</span>
                <div className="h-px flex-1 bg-[#163E26]/[0.09] dark:bg-[#8ED29E]/[0.15]" />
              </div>
              <ul className="space-y-2.5 sm:space-y-3">
                {summary.takeaways.map((point, idx) => (
                  <li
                    key={idx}
                    className="veld-well p-3 sm:p-3.5 flex items-start gap-2.5 sm:gap-3 text-[14px] sm:text-[15px] leading-[1.6] text-[#284031] dark:text-[#C4DEC9] break-words"
                  >
                    <span className="w-5 h-5 rounded-full bg-[#DFF0E4] dark:bg-[#1B422A] text-[#154027] dark:text-[#72C8A4] font-mono tabular-nums text-[11px] font-semibold flex items-center justify-center mt-0.5 shrink-0">
                      {idx + 1}
                    </span>
                    <span className="antialiased min-w-0 flex-1">{renderKeyPointText(point)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#647C6D] dark:text-[#8CB89C] tabular-nums">
            <span>
              {new Date(article.pubDate).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </span>
            {article.author && article.author !== article.source?.name && (
              <>
                <span>·</span>
                <span className="truncate max-w-[220px] sm:max-w-none">By {article.author}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {safePdfUrl && (
              <a
                href={safePdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="veld-btn veld-btn-sm min-h-[40px] sm:min-h-[32px] flex-1 sm:flex-initial"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Open PDF</span>
              </a>
            )}

            {safeArticleLink && (
              <a
                href={safeArticleLink}
                target="_blank"
                rel="noopener noreferrer"
                className="veld-btn-primary veld-btn-sm min-h-[40px] sm:min-h-[32px] flex-1 sm:flex-initial"
              >
                <span className="truncate">
                  {article.entryType === 'RESEARCH_PAPER'
                    ? 'View on arXiv'
                    : `Read on ${article.source?.name || 'Source'}`}
                </span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Branded Article Share Modal */}
      <ArticleShareModal
        article={enrichedArticle}
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
      />
    </div>
  );

  return createPortal(modalContent, document.body);
}
