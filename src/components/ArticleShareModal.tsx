'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Article } from '@/types';
import { getCompanyBrand, CompanyLogo } from '@/components/CompanyBrand';
import { X, Copy, Check, Share2, Send } from 'lucide-react';

interface ArticleShareModalProps {
  article: Article;
  isOpen: boolean;
  onClose: () => void;
}

const emptySubscribe = () => () => {};

export default function ArticleShareModal({
  article,
  isOpen,
  onClose,
}: ArticleShareModalProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const isMounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  if (!isOpen || !isMounted) return null;

  const brand = getCompanyBrand(article.lab || article.source?.name);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://latentspace.science';
  const shareUrl = `${origin}/news?article=${encodeURIComponent(article.id)}`;

  const cleanSummary = (article.aiSummary?.tldr || article.contentSnippet || '')
    .split(/\n{2,}/)[0]
    .trim();
  const labText = article.lab || 'Frontier AI';
  const sourceText = article.source?.name || 'LatentSpace';

  const formattedPostText = `${article.title}\n\n${cleanSummary}\n\nRead on LatentSpace:\n${shareUrl}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch (_) {}
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(formattedPostText);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2200);
    } catch (_) {}
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: article.title,
          text: cleanSummary,
          url: shareUrl,
        });
      } catch (_) {}
    } else {
      handleCopyLink();
    }
  };

  const handleShareX = () => {
    const text = encodeURIComponent(
      `${article.title}\n\n${cleanSummary.slice(0, 180)}${cleanSummary.length > 180 ? '...' : ''}`
    );
    const url = encodeURIComponent(shareUrl);
    window.open(`https://twitter.com/intent/tweet?text=${text}&url=${url}`, '_blank', 'noopener,noreferrer');
  };

  const handleShareLinkedIn = () => {
    const url = encodeURIComponent(shareUrl);
    window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`, '_blank', 'noopener,noreferrer');
  };

  const handleShareWhatsApp = () => {
    const text = encodeURIComponent(`*${article.title}*\n\n${cleanSummary}\n\nRead on LatentSpace:\n${shareUrl}`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const formattedDate = new Date(article.pubDate).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#0B1B13]/45 backdrop-blur-md select-none animate-fade-in">
      <div className="fixed inset-0" onClick={onClose} />

      {/* Frosted Share Modal */}
      <div className="relative w-full max-w-2xl veld-glass-strong rounded-[22px] text-[#14261B] dark:text-[#EAF6EC] z-10 overflow-hidden animate-modal-in flex flex-col">
        {/* Header Row */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15]">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-[#2F6140] dark:bg-[#5CC486]" />
            <span className="veld-eyebrow">Share Dispatch</span>
            <span className="font-mono tabular-nums text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
              #{article.id.slice(0, 8)}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="veld-btn-ghost h-8 w-8 p-0"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Share Body */}
        <div className="p-6 sm:p-7 space-y-6 overflow-y-auto veld-scroll max-h-[80vh]">
          {/* Preview Card */}
          <div className="veld-well p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13] text-[11.5px]">
              <div className="flex items-center gap-2">
                <div
                  className="w-6 h-6 rounded-[7px] border flex items-center justify-center p-0.5 shrink-0"
                  style={{
                    backgroundColor: brand.bgTint,
                    borderColor: brand.borderColor,
                  }}
                >
                  <CompanyLogo brandId={brand.id} className="w-3.5 h-3.5" />
                </div>
                <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                  {brand.name}
                </span>
                <span className="text-[#647C6D] dark:text-[#8CB89C]">·</span>
                <span className="text-[#3D5546] dark:text-[#A4C2AF]">{sourceText}</span>
              </div>

              <div className="flex items-center gap-2 text-[#647C6D] dark:text-[#8CB89C] font-mono tabular-nums text-[11px]">
                <span>{formattedDate}</span>
                <span>·</span>
                <span className="font-semibold text-[#2F6140] dark:text-[#72C8A4]">
                  {article.entryType === 'RESEARCH_PAPER' ? 'Research' : 'Dispatch'}
                </span>
              </div>
            </div>

            <h3 className="text-lg sm:text-xl font-semibold tracking-[-0.022em] leading-snug text-[#14261B] dark:text-[#EAF6EC]">
              {article.title}
            </h3>

            <div className="p-3.5 rounded-[12px] bg-white/75 dark:bg-[#0D2117]/75 border-l-2 border-[#2F6140] dark:border-[#5CC486] text-[13px] leading-relaxed text-[#284031] dark:text-[#C4DEC9]">
              <span className="veld-eyebrow block mb-1">Summary</span>
              {cleanSummary}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13] text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
              <div className="flex items-center gap-2.5">
                <span>
                  Impact:{' '}
                  <strong className="text-[#14261B] dark:text-[#EAF6EC]">
                    {article.aiSummary?.impact || 'Notable'}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Lab: <strong className="text-[#14261B] dark:text-[#EAF6EC]">{labText}</strong>
                </span>
              </div>
              <div className="font-mono text-[11px] font-medium text-[#2F6140] dark:text-[#72C8A4] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2F6140] dark:bg-[#5CC486]" />
                <span>latentspace.science</span>
              </div>
            </div>
          </div>

          {/* Quick Sharing Controls */}
          <div className="space-y-3">
            <span className="veld-eyebrow block">Share via</span>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button type="button" onClick={handleShareX} className="veld-btn veld-btn-sm">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                <span>X / Twitter</span>
              </button>

              <button type="button" onClick={handleShareLinkedIn} className="veld-btn veld-btn-sm">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                </svg>
                <span>LinkedIn</span>
              </button>

              <button type="button" onClick={handleShareWhatsApp} className="veld-btn veld-btn-sm">
                <Send className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>

              <button type="button" onClick={handleNativeShare} className="veld-btn veld-btn-sm">
                <Share2 className="w-3.5 h-3.5" />
                <span>More…</span>
              </button>
            </div>

            {/* Direct Link & Summary Copy */}
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyLink}
                className="veld-btn-primary flex-1"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Link copied' : 'Copy article link'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyText}
                className="veld-btn"
                title="Copy summary to clipboard"
              >
                {copiedText ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedText ? 'Summary copied' : 'Copy summary'}</span>
              </button>
            </div>

            {/* Direct URL */}
            <div className="veld-well px-3 py-2 font-mono text-[11px] text-[#4D6B59] dark:text-[#8CB89C] truncate select-all flex items-center justify-between gap-2">
              <span className="truncate">{shareUrl}</span>
              <span className="veld-eyebrow shrink-0">URL</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15] flex items-center justify-between text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
          <span>LatentSpace · Verified AI Dispatch</span>
          <button type="button" onClick={onClose} className="veld-btn-ghost h-7 px-2.5 text-[11.5px]">
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
