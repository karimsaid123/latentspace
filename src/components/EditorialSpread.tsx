'use client';

import React, { useState, useMemo, useEffect, memo } from 'react';
import { Article } from '@/types';
import { Bookmark, BookmarkCheck, ArrowRight } from 'lucide-react';
import ScrollReveal from './ScrollReveal';

const CATALOG_PAGE_SIZE = 24;

interface EditorialSpreadProps {
  articles: Article[];
  onSelectArticle: (article: Article) => void;
  bookmarkedIds?: string[];
  onToggleBookmark?: (id: string, e: React.MouseEvent) => void;
}

function getLeadExcerpt(article: Article): string {
  const raw = (article.aiSummary?.tldr || article.contentSnippet || '').trim();
  if (!raw) return '';
  return raw.split(/\n{2,}/)[0].trim();
}

function formatShortDate(pubDate?: string): string {
  if (!pubDate) return '';
  const ts = Date.parse(pubDate);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const EditorialSpread = memo(function EditorialSpread({
  articles,
  onSelectArticle,
  bookmarkedIds = [],
  onToggleBookmark,
}: EditorialSpreadProps) {
  const [visibleCatalogCount, setVisibleCatalogCount] = useState(CATALOG_PAGE_SIZE);
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);

  // Reset pagination whenever the article list identity changes
  useEffect(() => {
    setVisibleCatalogCount(CATALOG_PAGE_SIZE);
  }, [articles]);

  const savedIdSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  if (!articles || articles.length === 0) return null;

  const lead = articles[0];
  const second = articles[1];
  const third = articles[2];
  const archiveItems = articles.slice(3, 6);
  const catalogSlice = articles.slice(0, visibleCatalogCount);
  const remainingCount = Math.max(0, articles.length - visibleCatalogCount);

  const featuredPair = [second, third].filter(
    (item): item is Article => Boolean(item && item.id !== lead.id)
  );

  return (
    <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-10 pt-6 pb-8 select-none space-y-8">
      {/* ─────────────────────────────────────────────────────────────
          SECTION 1: LEAD EDITORIAL STORY (Frosted Cloud-Glow Card)
      ───────────────────────────────────────────────────────────── */}
      <section className="animate-fade-up">
        <article
          onClick={() => onSelectArticle(lead)}
          className="veld-glass-strong veld-cloud-glow p-6 sm:p-9 lg:p-10 cursor-pointer group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew-lg"
        >
          {/* Meta Eyebrow Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-[8px] bg-[#DFF0E4] dark:bg-[#1B422A]/85 text-[#154027] dark:text-[#CBEAD3] border border-[#2F6140]/[0.20] dark:border-[#6EA456]/[0.30] font-semibold text-[11px]">
                {lead.entryType === 'RESEARCH_PAPER' ? 'Research Paper' : 'Lead Story'}
              </span>
              {lead.lab && (
                <span className="veld-chip py-0.5 px-2 text-[11px] pointer-events-none">
                  {lead.lab}
                </span>
              )}
              <span className="text-[#647C6D] dark:text-[#8CB89C] text-[12px] font-medium">
                {lead.source.name}
              </span>
              {lead.arxivId && (
                <span className="font-mono tabular-nums text-[11px] text-[#4D6B59] dark:text-[#8CB89C] px-2 py-0.5 rounded-[7px] bg-[#F0F8F1]/80 dark:bg-[#132B1F]/70 border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.16]">
                  {lead.arxivId}
                </span>
              )}
              {formatShortDate(lead.pubDate) && (
                <span className="font-mono tabular-nums text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                  · {formatShortDate(lead.pubDate)}
                </span>
              )}
            </div>

            {onToggleBookmark && (
              <button
                type="button"
                onClick={(e) => onToggleBookmark(lead.id, e)}
                className="veld-btn-ghost h-8 px-2.5 text-[12px]"
                title={savedIdSet.has(lead.id) ? 'Saved' : 'Save story'}
              >
                {savedIdSet.has(lead.id) ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Lead Headline */}
          <h1 className="text-2xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors max-w-5xl break-words [overflow-wrap:anywhere]">
            {lead.title}
          </h1>

          {/* First-paragraph Standfirst */}
          {getLeadExcerpt(lead) && (
            <p className="mt-4 text-[15px] sm:text-base text-[#3D5546] dark:text-[#A4C2AF] max-w-3xl leading-[1.68] line-clamp-4">
              {getLeadExcerpt(lead)}
            </p>
          )}

          {/* Footer Byline & Read CTA */}
          <div className="mt-6 pt-4 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
            <span>By {lead.author || lead.source.name}</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1F5134] dark:text-[#72C8A4]">
              <span>Read briefing</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
            </span>
          </div>
        </article>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          SECTION 2: FEATURED DISPATCH PAIR (Balanced 2-Column Glass)
      ───────────────────────────────────────────────────────────── */}
      {featuredPair.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {featuredPair.map((story, idx) => {
            const isSaved = savedIdSet.has(story.id);
            const excerpt = getLeadExcerpt(story);
            return (
              <article
                key={story.id}
                onClick={() => onSelectArticle(story)}
                className="veld-glass p-6 sm:p-7 flex flex-col justify-between cursor-pointer group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="veld-eyebrow">
                        {idx === 0 ? 'Featured' : 'Dispatch'}
                      </span>
                      <span className="text-[#647C6D] dark:text-[#8CB89C]">·</span>
                      <span className="font-medium text-[#2B4736] dark:text-[#CBEAD3]">
                        {story.source.name}
                      </span>
                      {story.lab && (
                        <>
                          <span className="text-[#647C6D] dark:text-[#8CB89C]">·</span>
                          <span className="text-[#4D6B59] dark:text-[#8CB89C] font-medium">
                            {story.lab}
                          </span>
                        </>
                      )}
                    </div>

                    {onToggleBookmark && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleBookmark(story.id, e);
                        }}
                        className="veld-btn-ghost h-7 px-2 text-[11px]"
                        title={isSaved ? 'Saved' : 'Save story'}
                      >
                        {isSaved ? (
                          <BookmarkCheck className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.024em] leading-snug text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors break-words [overflow-wrap:anywhere]">
                    {story.title}
                  </h2>

                  {excerpt && (
                    <p className="mt-3 text-[13.5px] sm:text-sm text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed line-clamp-3">
                      {excerpt}
                    </p>
                  )}
                </div>

                <div className="mt-5 pt-3.5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13] flex items-center justify-between text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[#2B4736] dark:text-[#A7C8B2]">
                      {story.entryType === 'RESEARCH_PAPER' ? 'Research' : 'News'}
                    </span>
                    {story.arxivId && (
                      <span className="font-mono tabular-nums text-[11px]">{story.arxivId}</span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#1F5134] dark:text-[#72C8A4]">
                    <span>Read</span>
                    <ArrowRight className="w-3 h-3 transition-transform duration-200 group-hover:translate-x-1" />
                  </span>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SECTION 3: 3-COLUMN DISPATCH ARCHIVE
      ───────────────────────────────────────────────────────────── */}
      {archiveItems.length > 0 && (
        <section className="pt-2">
          <div className="flex items-baseline justify-between mb-4 px-1">
            <span className="veld-eyebrow">Recent Dispatches</span>
            <span className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
              Curated sector radar
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {archiveItems.map((item, idx) => {
              const displayIdx = String(idx + 4).padStart(2, '0');
              const isItemSaved = savedIdSet.has(item.id);
              const excerpt = getLeadExcerpt(item);
              return (
                <ScrollReveal key={item.id} yOffset={12} delayMs={(idx + 1) * 40} className="h-full">
                  <article
                    onClick={() => onSelectArticle(item)}
                    className="veld-glass p-5 sm:p-6 h-full flex flex-col justify-between cursor-pointer group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3 text-[11px]">
                        <span className="font-mono tabular-nums text-[#4D6B59] dark:text-[#8CB89C] font-medium truncate">
                          {displayIdx} · {item.source.name}
                        </span>
                        {item.lab && (
                          <span className="text-[#2B4736] dark:text-[#CBEAD3] font-medium shrink-0">
                            {item.lab}
                          </span>
                        )}
                      </div>

                      <h3 className="text-base sm:text-[17px] font-semibold tracking-[-0.02em] leading-snug text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors break-words [overflow-wrap:anywhere] mb-2.5">
                        {item.title}
                      </h3>

                      {excerpt && (
                        <p className="text-[13px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed line-clamp-3">
                          {excerpt}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-between text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                      <span>{item.entryType === 'RESEARCH_PAPER' ? 'Research paper' : 'Dispatch'}</span>
                      {onToggleBookmark && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleBookmark(item.id, e);
                          }}
                          className="veld-btn-ghost h-7 px-2 text-[11px]"
                          title={isItemSaved ? 'Saved' : 'Save story'}
                        >
                          {isItemSaved ? (
                            <BookmarkCheck className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SECTION 4: COMPLETE CATALOG ARCHIVE
      ───────────────────────────────────────────────────────────── */}
      <section className="pt-2">
        <div className="flex items-center justify-between mb-4 px-1">
          <span className="veld-eyebrow">Full Archive</span>
          {isCatalogOpen && (
            <button
              type="button"
              onClick={() => setIsCatalogOpen(false)}
              className="veld-btn-ghost h-7 px-2.5 text-[11.5px]"
            >
              Collapse archive
            </button>
          )}
        </div>

        {!isCatalogOpen ? (
          <div className="veld-glass px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <span className="text-[13px] text-[#3D5546] dark:text-[#A4C2AF] tabular-nums">
              <strong className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                {articles.length}
              </strong>{' '}
              stories in this archive
            </span>
            <button
              type="button"
              onClick={() => setIsCatalogOpen(true)}
              className="veld-btn"
            >
              Browse archive (+{Math.min(CATALOG_PAGE_SIZE, articles.length)})
            </button>
          </div>
        ) : (
          <div className="veld-view-enter space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {catalogSlice.map((art, idx) => {
                const isArtSaved = savedIdSet.has(art.id);
                const excerpt = getLeadExcerpt(art);
                return (
                  <article
                    key={`${art.id}_catalog_${idx}`}
                    onClick={() => onSelectArticle(art)}
                    className="veld-glass p-5 flex flex-col justify-between cursor-pointer group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#647C6D] dark:text-[#8CB89C] mb-2">
                        <span className="font-medium text-[#2B4736] dark:text-[#CBEAD3] truncate">
                          {art.source.name}
                        </span>
                        {art.lab && <span className="shrink-0">{art.lab}</span>}
                      </div>

                      <h3 className="text-[15.5px] font-semibold tracking-[-0.02em] leading-snug text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors line-clamp-3 mb-2">
                        {art.title}
                      </h3>

                      {excerpt && (
                        <p className="text-[12.5px] text-[#3D5546] dark:text-[#A4C2AF] line-clamp-3 leading-relaxed">
                          {excerpt}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex justify-between items-center text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                      <span>{art.entryType === 'RESEARCH_PAPER' ? 'Research' : 'News'}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {onToggleBookmark && (
                          <button
                            type="button"
                            onClick={(e) => onToggleBookmark(art.id, e)}
                            className="veld-btn-ghost h-7 px-2 text-[11px]"
                            title={isArtSaved ? 'Saved' : 'Save story'}
                          >
                            {isArtSaved ? (
                              <BookmarkCheck className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
                            ) : (
                              <Bookmark className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        <span className="font-semibold text-[#1F5134] dark:text-[#72C8A4] inline-flex items-center gap-1">
                          Read
                          <ArrowRight className="w-3 h-3 transition-transform duration-200 group-hover:translate-x-1" />
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {remainingCount > 0 && (
              <div className="veld-glass px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <span className="text-[13px] text-[#3D5546] dark:text-[#A4C2AF] tabular-nums">
                  Showing{' '}
                  <strong className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {catalogSlice.length}
                  </strong>{' '}
                  of{' '}
                  <strong className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {articles.length}
                  </strong>{' '}
                  stories
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleCatalogCount((prev) => prev + CATALOG_PAGE_SIZE)}
                  className="veld-btn"
                >
                  Load more stories (+{Math.min(CATALOG_PAGE_SIZE, remainingCount)})
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
});

export default EditorialSpread;
