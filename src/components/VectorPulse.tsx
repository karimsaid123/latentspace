'use client';

import React, { useState, useEffect, memo } from 'react';
import { X } from 'lucide-react';
import type { VectorMomentumStatus, VectorPulseSnapshot } from '@/types';

interface VectorPulseProps {
  snapshot: VectorPulseSnapshot;
  selectedVectorId: string | null;
  onSelectVector: (vectorId: string | null) => void;
  onClose: () => void;
  lastSyncedTime?: number;
}

function formatSyncAge(lastSyncedTime?: number, nowMs?: number): string {
  if (!lastSyncedTime || !nowMs || lastSyncedTime <= 0) return 'Live telemetry';
  const diffMin = Math.max(0, Math.floor((nowMs - lastSyncedTime) / 60_000));
  if (diffMin < 1) return 'Updated just now';
  if (diffMin === 1) return 'Updated 1m ago';
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  return `Updated ${hrs}h ago`;
}

function getStatusPillClass(status: VectorMomentumStatus, isSelected: boolean): string {
  if (isSelected) {
    return 'bg-[#2F6140] text-[#F7FDF7] border-[#1F5134]';
  }
  switch (status) {
    case 'SURGING':
      return 'bg-[#FDF5E5] dark:bg-[#3A2B14]/75 text-[#8E540E] dark:text-[#E5B24C] border-[#C47A1E]/25';
    case 'HIGH':
      return 'bg-[#E2F5E9] dark:bg-[#1B422A]/80 text-[#2C734B] dark:text-[#72C8A4] border-[#2C734B]/22';
    case 'ACTIVE':
      return 'bg-[#E2F4FA] dark:bg-[#163442]/80 text-[#297B9F] dark:text-[#58B4D4] border-[#297B9F]/22';
    case 'STABLE':
      return 'bg-[#F0F8F1] dark:bg-[#132B1F]/70 text-[#4D6B59] dark:text-[#8CB89C] border-[#163E26]/12 dark:border-[#8ED29E]/16';
    case 'COOLING':
      return 'bg-[#FDF1EC] dark:bg-[#3B1E18]/75 text-[#96341E] dark:text-[#E67658] border-[#C24B30]/22';
  }
}

const VectorPulse = memo(function VectorPulse({
  snapshot,
  selectedVectorId,
  onSelectVector,
  onClose,
  lastSyncedTime,
}: VectorPulseProps) {
  const [showAll, setShowAll] = useState(false);
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    const updateNow = () => setNowMs(Date.now());
    const initTimer = setTimeout(updateNow, 0);
    const interval = setInterval(updateNow, 30_000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, [lastSyncedTime]);

  if (!snapshot || !snapshot.vectors || snapshot.vectors.length === 0) {
    return null;
  }

  const visibleVectors = showAll ? snapshot.vectors : snapshot.vectors.slice(0, 5);
  const activeVector = selectedVectorId
    ? snapshot.vectors.find((v) => v.id === selectedVectorId)
    : undefined;

  return (
    <div
      role="dialog"
      aria-label="Research Vector Pulse"
      className="w-full veld-glass-strong p-4 sm:p-5 text-[#14261B] dark:text-[#EAF6EC] animate-modal-in select-none"
    >
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#2F6140] dark:bg-[#5CC486] shrink-0" />
          <span className="veld-eyebrow truncate">
            Research Pulse · {snapshot.windowDays}D Momentum
          </span>
          <span className="font-mono tabular-nums text-[11px] text-[#647C6D] dark:text-[#8CB89C] shrink-0">
            (n={snapshot.corpusSize})
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="veld-btn-ghost h-7 w-7 p-0 shrink-0"
          aria-label="Close Research Pulse"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Vector Rows */}
      <div className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.11] py-1">
        {visibleVectors.map((item, idx) => {
          const rank = String(idx + 1).padStart(2, '0');
          const isSelected = selectedVectorId === item.id;
          const isPositive = item.deltaPct >= 0;
          const signedDelta = `${isPositive ? '+' : ''}${item.deltaPct}%`;
          const fillPct = Math.max(8, Math.min(100, Math.round((item.barBlocks / 20) * 100)));

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectVector(isSelected ? null : item.id);
                onClose();
              }}
              aria-pressed={isSelected}
              className={`w-full text-left py-2 px-2.5 my-0.5 rounded-[11px] transition-colors cursor-pointer grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_92px_auto] items-center gap-2.5 text-[12.5px] ${
                isSelected
                  ? 'bg-[#DFF0E4] dark:bg-[#1B422A]/85 text-[#154027] dark:text-[#CBEAD3]'
                  : 'hover:bg-[#E2F2E3]/60 dark:hover:bg-[#1B422A]/45 text-[#14261B] dark:text-[#EAF6EC]'
              }`}
            >
              {/* Column 1: Rank + Label + Hits */}
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono tabular-nums text-[11px] text-[#647C6D] dark:text-[#8CB89C] shrink-0">
                  {rank}
                </span>
                <span className="font-semibold truncate">{item.label}</span>
                <span
                  className="font-mono tabular-nums text-[11px] text-[#647C6D] dark:text-[#8CB89C] shrink-0"
                  title={`${item.recentCount} recent / ${item.baselineCount} baseline publications`}
                >
                  {item.totalCount}
                </span>
              </div>

              {/* Column 2: Smooth Botanical Density Bar */}
              <div className="hidden sm:block h-1.5 w-full rounded-full bg-[#163E26]/[0.09] dark:bg-[#8ED29E]/[0.14] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    item.status === 'SURGING'
                      ? 'bg-[#C47A1E] dark:bg-[#E5B24C]'
                      : 'bg-[#2F6140] dark:bg-[#5CC486]'
                  }`}
                  style={{ width: `${fillPct}%` }}
                />
              </div>

              {/* Column 3: Delta % + Status Pill */}
              <div className="flex items-center justify-end gap-2 shrink-0 font-mono tabular-nums">
                <span
                  className={`text-[11.5px] font-semibold w-[46px] text-right ${
                    isPositive
                      ? 'text-[#2C734B] dark:text-[#5CC486]'
                      : 'text-[#C24B30] dark:text-[#E67658]'
                  }`}
                >
                  {signedDelta}
                </span>
                <span
                  className={`hidden sm:inline-flex items-center justify-center min-w-[68px] px-2 py-0.5 rounded-[7px] border text-[10px] font-semibold tracking-wide ${getStatusPillClass(
                    item.status,
                    isSelected
                  )}`}
                >
                  {isSelected ? 'ACTIVE' : item.status}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer Control Strip */}
      <div className="pt-3 mt-1 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
        <div className="flex flex-wrap items-center gap-2">
          {activeVector ? (
            <button
              type="button"
              onClick={() => {
                onSelectVector(null);
                onClose();
              }}
              className="veld-btn-ghost h-7 px-2.5 text-[11px] text-[#C24B30] dark:text-[#E67658]"
            >
              Clear active vector
            </button>
          ) : (
            <span>Select a topic to filter the feed</span>
          )}

          {snapshot.vectors.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="veld-btn-ghost h-7 px-2.5 text-[11px]"
            >
              {showAll ? 'Show top 5' : `Show all ${snapshot.vectors.length}`}
            </button>
          )}
        </div>

        <span className="font-mono tabular-nums text-[11px]">
          {formatSyncAge(lastSyncedTime, nowMs)}
        </span>
      </div>
    </div>
  );
});

export default VectorPulse;
