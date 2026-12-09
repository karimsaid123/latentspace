'use client';

import React, { useState, useMemo, useEffect, memo } from 'react';
import { Article } from '@/types';
import { Bookmark, BookmarkCheck } from 'lucide-react';

const INITIAL_GRID_COUNT = 18;
const PAGE_INCREMENT = 24;

interface EditorialSpreadProps {
  articles: Article[];
  onSelectArticle: (article: Article) => void;
  bookmarkedIds?: string[];
  onToggleBookmark?: (id: string, e: React.MouseEvent) => void;
}

function getExcerpt(article: Article): string {
  const raw = (article.aiSummary?.tldr || article.contentSnippet || '').trim();
  if (!raw) return '';
  return raw.split(/\n{2,}/)[0].trim();
}

function formatRelativeTime(pubDate?: string): string {
  if (!pubDate) return '';
  const ts = Date.parse(pubDate);
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const EditorialSpread = memo(function EditorialSpread({
  articles,
  onSelectArticle,
  bookmarkedIds = [],
  onToggleBookmark,
}: EditorialSpreadProps) {
  const [visibleCount, setVisibleCount] = useState(INITIAL_GRID_COUNT);

  useEffect(() => {
    setVisibleCount(INITIAL_GRID_COUNT);
  }, [articles]);

  const savedIdSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  if (!articles || articles.length === 0) return null;

  const lead = articles[0];
  const rest = articles.slice(1);
  const visibleRest = rest.slice(0, visibleCount);
  const remainingCount = Math.max(0, rest.length - visibleCount);

  const leadDate = formatRelativeTime(lead.pubDate);
  const leadExcerpt = getExcerpt(lead);
  const isLeadSaved = savedIdSet.has(lead.id);

  return (
    <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-8 pt-3.5 sm:pt-4 pb-28 md:pb-12 select-none space-y-5 sm:space-y-6">
      {/* Lead Story Card */}
      <article
        onClick={() => onSelectArticle(lead)}
        className="veld-glass-strong veld-cloud-glow p-4 sm:p-8 cursor-pointer group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew-lg"
      >
        <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
          <div className="flex items-center gap-1.5 text-[12px] sm:text-[12.5px] text-[#647C6D] dark:text-[#8CB89C] min-w-0">
            <span className="font-semibold text-[#1F5134] dark:text-[#72C8A4] truncate">
              {lead.source.name}
            </span>
            {leadDate && (
              <>
                <span>·</span>
                <span className="tabular-nums shrink-0">{leadDate}</span>
              </>
            )}
            {lead.entryType === 'RESEARCH_PAPER' && (
              <>
                <span>·</span>
                <span className="text-[#297B9F] dark:text-[#58B4D4] font-medium shrink-0">
                  Research
                </span>
              </>
            )}
          </div>

          {onToggleBookmark && (
            <button
              type="button"
              onClick={(e) => onToggleBookmark(lead.id, e)}
              className="min-w-[36px] min-h-[36px] -mr-1.5 flex items-center justify-center rounded-[9px] text-[#647C6D] hover:text-[#14261B] dark:text-[#8CB89C] dark:hover:text-[#EAF6EC] hover:bg-[#E2F2E3]/70 dark:hover:bg-[#1B422A]/60 transition-colors cursor-pointer shrink-0"
              aria-label={isLeadSaved ? 'Remove bookmark' : 'Bookmark story'}
              title={isLeadSaved ? 'Saved' : 'Save story'}
            >
              {isLeadSaved ? (
                <BookmarkCheck className="w-4 h-4 text-[#2F6140] dark:text-[#72C8A4]" />
              ) : (
                <Bookmark className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <h2 className="text-xl sm:text-3xl font-semibold tracking-[-0.028em] leading-[1.22] text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors max-w-4xl break-words [overflow-wrap:anywhere]">
          {lead.title}
        </h2>

        {leadExcerpt && (
          <p className="mt-2.5 sm:mt-3 text-[14px] sm:text-[15px] text-[#3D5546] dark:text-[#A4C2AF] max-w-3xl leading-[1.65] line-clamp-3 sm:line-clamp-2 break-words">
            {leadExcerpt}
          </p>
        )}
      </article>

      {/* Clean 1-Col Mobile / 2-3 Col Desktop Article Grid */}
      {visibleRest.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {visibleRest.map((article) => {
            const isSaved = savedIdSet.has(article.id);
            const excerpt = getExcerpt(article);
            const relDate = formatRelativeTime(article.pubDate);

            return (
              <article
                key={article.id}
                onClick={() => onSelectArticle(article)}
                className="veld-glass p-4 sm:p-6 flex flex-col justify-between cursor-pointer group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 text-[12px] text-[#647C6D] dark:text-[#8CB89C] min-w-0">
                      <span className="font-medium text-[#2B4736] dark:text-[#CBEAD3] truncate">
                        {article.source.name}
                      </span>
                      {relDate && (
                        <>
                          <span>·</span>
                          <span className="tabular-nums shrink-0">{relDate}</span>
                        </>
                      )}
                      {article.entryType === 'RESEARCH_PAPER' && (
                        <>
                          <span>·</span>
                          <span className="text-[#297B9F] dark:text-[#58B4D4] font-medium shrink-0">
                            Paper
                          </span>
                        </>
                      )}
                    </div>

                    {onToggleBookmark && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleBookmark(article.id, e);
                        }}
                        className="min-w-[36px] min-h-[36px] -mr-1.5 flex items-center justify-center rounded-[9px] text-[#647C6D] hover:text-[#14261B] dark:text-[#8CB89C] dark:hover:text-[#EAF6EC] hover:bg-[#E2F2E3]/70 dark:hover:bg-[#1B422A]/60 transition-colors cursor-pointer shrink-0"
                        aria-label={isSaved ? 'Remove bookmark' : 'Bookmark story'}
                        title={isSaved ? 'Saved' : 'Save story'}
                      >
                        {isSaved ? (
                          <BookmarkCheck className="w-4 h-4 text-[#2F6140] dark:text-[#72C8A4]" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>

                  <h3 className="text-[16px] font-semibold tracking-[-0.02em] leading-snug text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors line-clamp-3 break-words [overflow-wrap:anywhere]">
                    {article.title}
                  </h3>

                  {excerpt && (
                    <p className="mt-2 text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed line-clamp-2 break-words">
                      {excerpt}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Load More Control */}
      {remainingCount > 0 && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + PAGE_INCREMENT)}
            className="veld-btn"
          >
            Show more stories (+{Math.min(PAGE_INCREMENT, remainingCount)})
          </button>
        </div>
      )}
    </div>
  );
});

export default EditorialSpread;
