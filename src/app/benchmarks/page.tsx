'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { ArrowUpDown, ExternalLink } from 'lucide-react';
import { getCompanyBrand, CompanyLogo } from '@/components/CompanyBrand';
import { BenchmarkResponse } from '@/types/benchmark';
import {
  VERIFIED_BENCHMARK_SNAPSHOT,
  VERIFIED_SNAPSHOT_UPDATED_AT,
} from '@/lib/benchmark-client';
import { LmsysArenaModel } from '@/lib/lmarena-client';
import Footer from '@/components/Footer';
import GlobalHeader from '@/components/GlobalHeader';
import { triggerWindGust } from '@/lib/meadow-world';

type BenchmarkTab = 'leaderboard' | 'charts' | 'arena';
type CategoryFilter = 'ALL' | 'Frontier' | 'Open Weights' | 'Specialized';
type TableSortField = 'rank' | 'intelligence' | 'speed' | 'cost' | 'name';

export default function BenchmarksPage() {
  const [data, setData] = useState<BenchmarkResponse | null>(null);
  const [arenaModels, setArenaModels] = useState<LmsysArenaModel[]>([]);
  const [arenaLoading, setArenaLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<BenchmarkTab>('leaderboard');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [tableSort, setTableSort] = useState<TableSortField>('rank');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadBenchmarks() {
      try {
        const res = await fetch('/api/benchmarks', { signal: controller.signal });
        if (res.ok) {
          const json: BenchmarkResponse = await res.json();
          setData(json);
        } else {
          setData({
            source: 'verified_telemetry_snapshot',
            attribution: {
              provider: 'Artificial Analysis',
              url: 'https://artificialanalysis.ai',
              notice: 'Independent analysis of AI models and benchmarks via Artificial Analysis API',
            },
            models: VERIFIED_BENCHMARK_SNAPSHOT,
            lastUpdated: VERIFIED_SNAPSHOT_UPDATED_AT,
          });
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setData({
          source: 'verified_telemetry_snapshot',
          attribution: {
            provider: 'Artificial Analysis',
            url: 'https://artificialanalysis.ai',
            notice: 'Independent analysis of AI models and benchmarks via Artificial Analysis API',
          },
          models: VERIFIED_BENCHMARK_SNAPSHOT,
          lastUpdated: VERIFIED_SNAPSHOT_UPDATED_AT,
        });
      }
    }

    async function loadArena() {
      try {
        const res = await fetch('/api/benchmarks/arena', { signal: controller.signal });
        if (res.ok) {
          const json = await res.json();
          if (json?.models && Array.isArray(json.models)) {
            setArenaModels(json.models);
          }
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      } finally {
        if (!controller.signal.aborted) {
          setArenaLoading(false);
        }
      }
    }

    loadBenchmarks();
    loadArena();
    return () => controller.abort();
  }, []);

  const models = useMemo(() => {
    return data?.models || VERIFIED_BENCHMARK_SNAPSHOT;
  }, [data]);

  const filteredModels = useMemo(() => {
    if (categoryFilter === 'ALL') return models;
    return models.filter((m) => m.category === categoryFilter);
  }, [models, categoryFilter]);

  const intelligenceSorted = useMemo(() => {
    return [...models].sort(
      (a, b) => b.evaluations.intelligenceIndex - a.evaluations.intelligenceIndex
    );
  }, [models]);

  const speedSorted = useMemo(() => {
    return [...models].sort(
      (a, b) => b.evaluations.speedTokensPerSecond - a.evaluations.speedTokensPerSecond
    );
  }, [models]);

  const costSorted = useMemo(() => {
    return [...models].sort(
      (a, b) => (a.evaluations.blendedPricePer1M || 0) - (b.evaluations.blendedPricePer1M || 0)
    );
  }, [models]);

  const topIntelligence = intelligenceSorted[0];
  const topSpeed = speedSorted[0];
  const bestValue = useMemo(() => {
    // Best intelligence-per-dollar among strong models (IQ >= 35)
    const contenders = models.filter(
      (m) => m.evaluations.intelligenceIndex >= 35 && (m.evaluations.blendedPricePer1M || 0) > 0
    );
    if (contenders.length === 0) return costSorted[0];
    return [...contenders].sort(
      (a, b) =>
        b.evaluations.intelligenceIndex / (b.evaluations.blendedPricePer1M || 1) -
        a.evaluations.intelligenceIndex / (a.evaluations.blendedPricePer1M || 1)
    )[0];
  }, [models, costSorted]);

  const chartScales = useMemo(() => {
    const maxIqRaw = Math.max(65, ...models.map((m) => m.evaluations.intelligenceIndex || 0));
    const minIqRaw = Math.min(...models.map((m) => m.evaluations.intelligenceIndex || 0), 28);
    const maxSpeedRaw = Math.max(190, ...models.map((m) => m.evaluations.speedTokensPerSecond || 0));
    const minSpeedRaw = Math.min(...models.map((m) => m.evaluations.speedTokensPerSecond || 0), 20);
    const maxCostRaw = Math.max(14, ...models.map((m) => m.evaluations.blendedPricePer1M || 0));

    return {
      maxIq: Math.ceil(maxIqRaw / 5) * 5,
      minIq: Math.max(0, Math.floor(minIqRaw / 5) * 5),
      maxSpeed: Math.ceil(maxSpeedRaw / 50) * 50,
      minSpeed: Math.max(0, Math.floor(minSpeedRaw / 10) * 10),
      maxCost: Math.ceil(maxCostRaw / 2) * 2,
    };
  }, [models]);

  const tableSortedModels = useMemo(() => {
    const list = [...filteredModels];
    list.sort((a, b) => {
      let diff = 0;
      if (tableSort === 'rank') diff = a.metrics.rank - b.metrics.rank;
      if (tableSort === 'intelligence')
        diff = b.evaluations.intelligenceIndex - a.evaluations.intelligenceIndex;
      if (tableSort === 'speed')
        diff = b.evaluations.speedTokensPerSecond - a.evaluations.speedTokensPerSecond;
      if (tableSort === 'cost')
        diff = (a.evaluations.blendedPricePer1M || 0) - (b.evaluations.blendedPricePer1M || 0);
      if (tableSort === 'name') diff = a.name.localeCompare(b.name);
      return sortAsc ? -diff : diff;
    });
    return list;
  }, [filteredModels, tableSort, sortAsc]);

  const toggleSort = (field: TableSortField) => {
    if (tableSort === field) {
      setSortAsc(!sortAsc);
    } else {
      setTableSort(field);
      setSortAsc(false);
    }
  };

  const handleTabChange = (nextTab: BenchmarkTab) => {
    setActiveTab(nextTab);
    triggerWindGust({ xNorm: 0.6, yNorm: 0.92, strength: 0.45, direction: 1, tint: 'emerald' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-[#14261B] dark:text-[#EAF6EC]">
      <GlobalHeader active="benchmarks" />

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-8 pt-5 sm:pt-7 pb-28 md:pb-24 select-none veld-view-enter space-y-5 sm:space-y-6">
        {/* Compact Header + 3-Tab Segmented Switch */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3.5 sm:gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC]">
              AI Model Benchmarks
            </h1>
            <p className="text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] mt-1">
              Independent intelligence, speed, and pricing rankings.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Benchmark views"
            className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center gap-0.5 rounded-[11px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.16] bg-[#D9EAE0]/[0.55] dark:bg-[#0D2117]/[0.70] p-[3px] shrink-0"
          >
            {(
              [
                { id: 'leaderboard', label: 'Leaderboard' },
                { id: 'charts', label: 'Charts' },
                { id: 'arena', label: 'Human Arena' },
              ] as const
            ).map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleTabChange(tab.id)}
                  className={`min-h-[36px] sm:min-h-0 px-2.5 sm:px-3.5 py-1.5 rounded-[8px] text-[12.5px] font-medium transition-all cursor-pointer whitespace-nowrap text-center ${
                    isSelected
                      ? 'bg-white/95 dark:bg-[#1B422A] text-[#14261B] dark:text-[#EAF6EC] shadow-xs font-semibold'
                      : 'text-[#3D5546] dark:text-[#A4C2AF] hover:text-[#14261B] dark:hover:text-[#EAF6EC]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            TAB 1: LEADERBOARD (Default)
        ───────────────────────────────────────────────────────────── */}
        {activeTab === 'leaderboard' && (
          <div className="space-y-6 veld-view-enter">
            {/* 3 Clean Highlight Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="veld-glass veld-cloud-glow p-5">
                <span className="text-[12px] font-medium text-[#4D6B59] dark:text-[#8CB89C]">
                  Top Intelligence
                </span>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-semibold font-mono tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                    {topIntelligence?.evaluations.intelligenceIndex ?? 65}
                  </span>
                  <span className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">/ 100</span>
                </div>
                <div className="mt-2 text-[14px] font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
                  {topIntelligence?.name}
                </div>
                <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                  {topIntelligence?.creator.name}
                </div>
              </div>

              <div className="veld-glass p-5">
                <span className="text-[12px] font-medium text-[#4D6B59] dark:text-[#8CB89C]">
                  Fastest Output
                </span>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-semibold font-mono tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                    {topSpeed?.evaluations.speedTokensPerSecond ?? 413}
                  </span>
                  <span className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">tok/s</span>
                </div>
                <div className="mt-2 text-[14px] font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
                  {topSpeed?.name}
                </div>
                <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                  {topSpeed?.creator.name}
                </div>
              </div>

              <div className="veld-glass p-5">
                <span className="text-[12px] font-medium text-[#4D6B59] dark:text-[#8CB89C]">
                  Best Value
                </span>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-semibold font-mono tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                    ${(bestValue?.evaluations.blendedPricePer1M ?? 0.2).toFixed(2)}
                  </span>
                  <span className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">/ 1M tokens</span>
                </div>
                <div className="mt-2 text-[14px] font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
                  {bestValue?.name}
                </div>
                <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                  {bestValue?.creator.name} · IQ {bestValue?.evaluations.intelligenceIndex}
                </div>
              </div>
            </div>

            {/* Clean Category Filter Row (horizontally scrollable on phones) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap sm:flex-wrap -mx-1 px-1 pb-0.5">
              {(['ALL', 'Frontier', 'Open Weights', 'Specialized'] as CategoryFilter[]).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`shrink-0 ${
                      categoryFilter === cat ? 'veld-chip veld-chip-active' : 'veld-chip'
                    }`}
                  >
                    {cat === 'ALL' ? 'All Models' : cat}
                  </button>
                )
              )}
            </div>

            {/* Dedicated Mobile Card List (< md — zero horizontal table scroll!) */}
            <div className="md:hidden space-y-3">
              {tableSortedModels.map((m) => {
                const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                const iqPct = Math.min(
                  100,
                  Math.round((m.evaluations.intelligenceIndex / chartScales.maxIq) * 100)
                );
                return (
                  <div key={m.id} className="veld-glass p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-[7px] bg-[#DFF0E4] dark:bg-[#1B422A] text-[#154027] dark:text-[#72C8A4] font-mono tabular-nums text-[11px] font-semibold shrink-0">
                          #{m.metrics.rank}
                        </span>
                        <div
                          className="w-7 h-7 rounded-[8px] border flex items-center justify-center p-1 shrink-0 bg-white dark:bg-[#132B1F]"
                          style={{ borderColor: brand.borderColor }}
                        >
                          <CompanyLogo brandId={brand.id} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[14.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
                            {m.name}
                          </div>
                          <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C] truncate">
                            {m.creator.name}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-mono tabular-nums text-[17px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                          {m.evaluations.intelligenceIndex}
                        </span>
                        <span className="block text-[10.5px] text-[#647C6D] dark:text-[#8CB89C]">
                          IQ / 100
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-2 rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.14] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2F6140] dark:bg-[#5CC486]"
                        style={{ width: `${iqPct}%` }}
                      />
                    </div>

                    <div className="flex items-center gap-2 flex-wrap pt-0.5 text-[12px] font-mono tabular-nums">
                      <span className="veld-well px-2.5 py-1 text-[#2B4736] dark:text-[#CBEAD3]">
                        Speed: {m.evaluations.speedTokensPerSecond} tok/s
                      </span>
                      <span className="veld-well px-2.5 py-1 text-[#2B4736] dark:text-[#CBEAD3]">
                        Price: ${m.evaluations.blendedPricePer1M?.toFixed(2)}/1M
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Clean 5-Column Scannable Comparison Table (md+ desktop) */}
            <div className="hidden md:block veld-glass overflow-x-auto veld-scroll">
              <table className="w-full text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15] text-[11.5px] font-medium text-[#4D6B59] dark:text-[#8CB89C]">
                    <th
                      onClick={() => toggleSort('rank')}
                      className="py-3.5 pl-5 pr-3 w-16 cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
                    >
                      <span className="inline-flex items-center gap-1">
                        Rank <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th
                      onClick={() => toggleSort('name')}
                      className="py-3.5 px-4 cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
                    >
                      <span className="inline-flex items-center gap-1">
                        Model &amp; Company <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th
                      onClick={() => toggleSort('intelligence')}
                      className="py-3.5 px-4 w-56 cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
                    >
                      <span className="inline-flex items-center gap-1">
                        Intelligence <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th
                      onClick={() => toggleSort('speed')}
                      className="py-3.5 px-4 text-right cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        Speed <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th
                      onClick={() => toggleSort('cost')}
                      className="py-3.5 pl-4 pr-5 text-right cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        Price <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.11]">
                  {tableSortedModels.map((m) => {
                    const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                    const iqPct = Math.min(
                      100,
                      Math.round((m.evaluations.intelligenceIndex / chartScales.maxIq) * 100)
                    );
                    return (
                      <tr
                        key={m.id}
                        className="hover:bg-[#E2F2E3]/45 dark:hover:bg-[#1B422A]/35 transition-colors"
                      >
                        <td className="py-3.5 pl-5 pr-3 font-mono tabular-nums font-medium text-[#647C6D] dark:text-[#8CB89C]">
                          {m.metrics.rank}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div
                              className="w-7 h-7 rounded-[8px] border flex items-center justify-center p-1 shrink-0 bg-white dark:bg-[#132B1F]"
                              style={{ borderColor: brand.borderColor }}
                            >
                              <CompanyLogo brandId={brand.id} className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
                                {m.name}
                              </div>
                              <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                                {m.creator.name}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-2 rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.14] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#2F6140] dark:bg-[#5CC486]"
                                style={{ width: `${iqPct}%` }}
                              />
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC] w-7 text-right">
                              {m.evaluations.intelligenceIndex}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                          {m.evaluations.speedTokensPerSecond}{' '}
                          <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                            tok/s
                          </span>
                        </td>
                        <td className="py-3.5 pl-4 pr-5 text-right font-mono tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                          ${m.evaluations.blendedPricePer1M?.toFixed(2)}
                          <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                            /1M
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────
            TAB 2: CHARTS (Deep Velvet Pine Pareto + Visual Comparisons)
        ───────────────────────────────────────────────────────────── */}
        {activeTab === 'charts' && (
          <div className="space-y-6 veld-view-enter">
            {/* Speed vs. Intelligence Pareto Frontier */}
            <div className="veld-instrument p-4 sm:p-7 min-w-0 overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
                    Speed vs. Intelligence
                  </h2>
                  <p className="text-[12.5px] text-[#4D6B59] dark:text-[#8CB89C]">
                    Top-right models deliver both high reasoning scores and fast output. Tap any node to inspect.
                  </p>
                </div>
              </div>

              <div className="relative w-full h-[320px] sm:h-[390px] rounded-[14px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-[#F7FBF8] dark:bg-[#0B1912]/70 p-3 sm:p-4 overflow-hidden">
                <div className="absolute top-0 bottom-0 left-1/2 w-px border-r border-dashed border-[#163E26]/[0.13] dark:border-[#8ED29E]/[0.18]" />
                <div className="absolute left-0 right-0 top-1/2 h-px border-b border-dashed border-[#163E26]/[0.13] dark:border-[#8ED29E]/[0.18]" />

                <div className="absolute top-3 left-4 font-mono text-[10px] uppercase tracking-[0.06em] text-[#5C7566]/85 dark:text-[#8CB89C]/75">
                  High Intelligence
                </div>
                <div className="absolute top-3 right-4 font-mono text-[10px] uppercase tracking-[0.06em] text-[#1E7A48] dark:text-[#72C8A4] text-right font-semibold">
                  Smart &amp; Fast
                </div>
                <div className="absolute bottom-3 left-4 font-mono text-[10px] uppercase tracking-[0.06em] text-[#5C7566]/75 dark:text-[#8CB89C]/65">
                  Specialized
                </div>
                <div className="absolute bottom-3 right-4 font-mono text-[10px] uppercase tracking-[0.06em] text-[#5C7566]/85 dark:text-[#8CB89C]/75 text-right">
                  Fast &amp; Lightweight
                </div>

                {(() => {
                  const speedSpan = Math.max(1, chartScales.maxSpeed - chartScales.minSpeed);
                  const rawIqSpan = Math.max(1, chartScales.maxIq - chartScales.minIq);
                  const iqPad = Math.max(4, rawIqSpan * 0.11);
                  const iqMinPadded = Math.max(0, chartScales.minIq - iqPad);
                  const iqMaxPadded = chartScales.maxIq + iqPad;
                  const iqSpanPadded = Math.max(1, iqMaxPadded - iqMinPadded);

                  const positioned = models.map((m) => {
                    const xPct = Math.max(
                      7,
                      Math.min(
                        93,
                        ((m.evaluations.speedTokensPerSecond - chartScales.minSpeed) / speedSpan) *
                          84 +
                          8
                      )
                    );
                    const yPct = Math.max(
                      12,
                      Math.min(
                        82,
                        100 -
                          (((m.evaluations.intelligenceIndex - iqMinPadded) / iqSpanPadded) * 70 +
                            16)
                      )
                    );
                    return { m, xPct, yPct };
                  });

                  const placements: ('bottom' | 'top' | 'right' | 'left')[] = [];
                  for (let i = 0; i < positioned.length; i++) {
                    const cur = positioned[i];
                    let nearbyCount = 0;
                    for (let j = 0; j < i; j++) {
                      const prev = positioned[j];
                      if (
                        Math.abs(cur.xPct - prev.xPct) < 8.5 &&
                        Math.abs(cur.yPct - prev.yPct) < 11
                      ) {
                        nearbyCount++;
                      }
                    }
                    const cycle: ('bottom' | 'top' | 'right' | 'left')[] =
                      cur.xPct > 84
                        ? ['left', 'top', 'bottom', 'left']
                        : cur.yPct > 74
                          ? ['top', 'right', 'left', 'top']
                          : ['bottom', 'top', 'right', 'left'];
                    placements.push(cycle[nearbyCount % cycle.length]);
                  }

                  return positioned.map(({ m, xPct, yPct }, idx) => {
                    const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                    const isSelected = selectedModelId === m.id;
                    const labelPos = placements[idx];
                    const labelClass =
                      labelPos === 'top'
                        ? 'bottom-full left-1/2 -translate-x-1/2 mb-1'
                        : labelPos === 'right'
                          ? 'left-full top-1/2 -translate-y-1/2 ml-1.5'
                          : labelPos === 'left'
                            ? 'right-full top-1/2 -translate-y-1/2 mr-1.5'
                            : 'top-full left-1/2 -translate-x-1/2 mt-1';

                    return (
                      <div
                        key={m.id}
                        onClick={() => setSelectedModelId(isSelected ? null : m.id)}
                        style={{ left: `${xPct}%`, top: `${yPct}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-all duration-200 z-20 group ${
                          isSelected ? 'scale-125 z-40' : 'hover:scale-110'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-[9px] border flex items-center justify-center p-1 bg-white dark:bg-[#F7FCF8] shadow-sm transition-all ${
                            isSelected
                              ? 'ring-2 ring-[#2C734B] dark:ring-[#6EA456] border-[#2C734B] dark:border-[#6EA456]'
                              : 'border-[#163E26]/16 dark:border-[#8ED29E]/40'
                          }`}
                        >
                          <CompanyLogo brandId={brand.id} className="w-4 h-4" />
                        </div>

                        <div
                          className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2 ${
                            isSelected ? 'flex' : 'hidden group-hover:flex'
                          } flex-col items-center pointer-events-none z-50 whitespace-nowrap animate-fade-in`}
                        >
                          <div className="rounded-[10px] bg-white dark:bg-[#132B1F] text-[#14261B] dark:text-[#EAF6EC] border border-[#163E26]/16 dark:border-[#8ED29E]/30 px-3 py-1.5 shadow-lg flex flex-col gap-0.5">
                            <span className="text-[11.5px] font-semibold">{m.name}</span>
                            <div className="flex items-center gap-2 font-mono tabular-nums text-[10.5px] text-[#4D6B59] dark:text-[#B7D3BF]">
                              <span>IQ {m.evaluations.intelligenceIndex}</span>
                              <span>·</span>
                              <span>{m.evaluations.speedTokensPerSecond} tok/s</span>
                              <span>·</span>
                              <span>${m.evaluations.blendedPricePer1M?.toFixed(2)}/1M</span>
                            </div>
                          </div>
                        </div>

                        <span
                          className={`absolute ${labelClass} font-mono text-[9.5px] text-[#284031] dark:text-[#CBEAD3]/90 whitespace-nowrap bg-white/90 dark:bg-[#0B1912]/80 border border-[#163E26]/10 dark:border-transparent px-1.5 rounded-[4px] pointer-events-none`}
                        >
                          {m.slug.split('-')[0]}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>

              <div className="flex flex-wrap justify-between items-center pt-3.5 gap-3 font-mono text-[11px] text-[#4D6B59] dark:text-[#8CB89C]">
                <span>X-Axis: Output speed (tok/s) →</span>
                <span>↑ Y-Axis: Intelligence score</span>
              </div>
            </div>

            {/* Clean 2-Column Visual Bar Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Top Intelligence */}
              <div className="veld-glass p-6">
                <div className="flex items-center justify-between pb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13]">
                  <span className="text-[14px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    Intelligence Score
                  </span>
                  <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                    Higher is better
                  </span>
                </div>
                <div className="space-y-3.5 mt-5">
                  {intelligenceSorted.slice(0, 10).map((m) => {
                    const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                    const pct = Math.min(
                      100,
                      Math.round((m.evaluations.intelligenceIndex / chartScales.maxIq) * 100)
                    );
                    return (
                      <div key={m.id}>
                        <div className="flex items-center justify-between text-[12.5px] mb-1.5 gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CompanyLogo brandId={brand.id} className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-medium text-[#14261B] dark:text-[#EAF6EC] truncate">
                              {m.name}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC] shrink-0">
                            {m.evaluations.intelligenceIndex}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.13] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#2F6140] dark:bg-[#5CC486]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Output Speed */}
              <div className="veld-glass p-6">
                <div className="flex items-center justify-between pb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13]">
                  <span className="text-[14px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    Output Speed
                  </span>
                  <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                    Tokens / sec
                  </span>
                </div>
                <div className="space-y-3.5 mt-5">
                  {speedSorted.slice(0, 10).map((m) => {
                    const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                    const pct = Math.min(
                      100,
                      Math.round((m.evaluations.speedTokensPerSecond / chartScales.maxSpeed) * 100)
                    );
                    return (
                      <div key={m.id}>
                        <div className="flex items-center justify-between text-[12.5px] mb-1.5 gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CompanyLogo brandId={brand.id} className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-medium text-[#14261B] dark:text-[#EAF6EC] truncate">
                              {m.name}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC] shrink-0">
                            {m.evaluations.speedTokensPerSecond} tok/s
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.13] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#297B9F] dark:bg-[#58B4D4]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Most Affordable */}
              <div className="veld-glass p-6 lg:col-span-2">
                <div className="flex items-center justify-between pb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13]">
                  <span className="text-[14px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    Blended Price (per 1M Tokens)
                  </span>
                  <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                    Lower is cheaper
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3.5 mt-5">
                  {costSorted.slice(0, 10).map((m) => {
                    const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                    const cost = m.evaluations.blendedPricePer1M || 0;
                    const pct = Math.min(100, Math.round((cost / chartScales.maxCost) * 100));
                    const barColor = cost < 2 ? '#2C734B' : cost < 8 ? '#C47A1E' : '#C24B30';
                    return (
                      <div key={m.id}>
                        <div className="flex items-center justify-between text-[12.5px] mb-1.5 gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CompanyLogo brandId={brand.id} className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-medium text-[#14261B] dark:text-[#EAF6EC] truncate">
                              {m.name}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC] shrink-0">
                            ${cost.toFixed(2)}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.13] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(5, pct)}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────
            TAB 3: HUMAN ARENA (LMSYS Chatbot Arena)
        ───────────────────────────────────────────────────────────── */}
        {activeTab === 'arena' && (
          <div className="space-y-4 veld-view-enter">
            <div className="veld-glass p-4 sm:p-7">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between sm:pb-5 sm:border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] gap-3.5 sm:mb-5">
                <div>
                  <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
                    LMSYS Chatbot Arena
                  </h2>
                  <p className="text-[13px] text-[#3D5546] dark:text-[#A4C2AF] mt-0.5">
                    Blind side-by-side chat rankings voted on by over 1 million people.
                  </p>
                </div>

                <a
                  href="https://huggingface.co/spaces/lmarena-ai/chatbot-arena-leaderboard"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="veld-btn veld-btn-sm min-h-[36px] shrink-0 self-start sm:self-auto"
                >
                  <span>View on Hugging Face</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {arenaLoading ? (
                <div className="py-12 text-center text-[13px] text-[#647C6D] dark:text-[#8CB89C]">
                  Loading human preference rankings…
                </div>
              ) : (
                <>
                  {/* Dedicated Mobile Card List (< md) */}
                  <div className="md:hidden space-y-3 mt-4 pt-4 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
                    {arenaModels.slice(0, 15).map((model) => {
                      const maxElo = arenaModels[0]?.elo || 1550;
                      const minElo = 1350;
                      const pct = Math.max(
                        10,
                        Math.min(100, ((model.elo - minElo) / (maxElo - minElo)) * 100)
                      );
                      return (
                        <div key={model.modelName} className="veld-well p-3.5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                className={`inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-[7px] font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                                  model.rank <= 3
                                    ? 'bg-[#DFF0E4] dark:bg-[#1B422A] text-[#154027] dark:text-[#72C8A4] border border-[#2F6140]/25'
                                    : 'bg-white/70 dark:bg-[#132B1F] text-[#647C6D] dark:text-[#8CB89C]'
                                }`}
                              >
                                #{model.rank}
                              </span>
                              <div className="min-w-0">
                                <div className="text-[14px] font-semibold text-[#14261B] dark:text-[#EAF6EC] break-words">
                                  {model.modelName}
                                </div>
                                <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                                  {model.organization}
                                </div>
                              </div>
                            </div>

                            <div className="text-right shrink-0 font-mono tabular-nums">
                              <span className="text-[15.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                                {model.elo}
                              </span>
                              <span className="block text-[10.5px] text-[#647C6D] dark:text-[#8CB89C]">
                                Elo
                              </span>
                            </div>
                          </div>

                          <div className="w-full rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.14] h-1.5 overflow-hidden">
                            <div
                              className="bg-[#2F6140] dark:bg-[#5CC486] h-full rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <div className="text-[11.5px] font-mono tabular-nums text-[#647C6D] dark:text-[#8CB89C]">
                            {model.votes.toLocaleString()} human votes
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (md+) */}
                  <div className="hidden md:block overflow-x-auto veld-scroll">
                    <table className="w-full text-left text-[13.5px]">
                      <thead>
                        <tr className="border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15] text-[11.5px] font-medium text-[#4D6B59] dark:text-[#8CB89C]">
                          <th className="py-3 px-4 w-16">Rank</th>
                          <th className="py-3 px-4">Model</th>
                          <th className="py-3 px-4">Organization</th>
                          <th className="py-3 px-4 w-52">Arena Elo</th>
                          <th className="py-3 px-4 text-right">Votes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.11]">
                        {arenaModels.slice(0, 15).map((model) => {
                          const maxElo = arenaModels[0]?.elo || 1550;
                          const minElo = 1350;
                          const pct = Math.max(
                            10,
                            Math.min(100, ((model.elo - minElo) / (maxElo - minElo)) * 100)
                          );

                          return (
                            <tr
                              key={model.modelName}
                              className="hover:bg-[#E2F2E3]/45 dark:hover:bg-[#1B422A]/35 transition-colors"
                            >
                              <td className="py-3.5 px-4 font-mono tabular-nums">
                                {model.rank <= 3 ? (
                                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-[7px] bg-[#DFF0E4] dark:bg-[#1B422A] text-[#154027] dark:text-[#72C8A4] border border-[#2F6140]/25 font-semibold text-[11px]">
                                    {model.rank}
                                  </span>
                                ) : (
                                  <span className="font-medium text-[#647C6D] dark:text-[#8CB89C]">
                                    {model.rank}
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                                {model.modelName}
                              </td>
                              <td className="py-3.5 px-4 text-[#3D5546] dark:text-[#A4C2AF]">
                                {model.organization}
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-2.5">
                                  <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC] w-11">
                                    {model.elo}
                                  </span>
                                  <div className="flex-1 rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.14] h-1.5 overflow-hidden">
                                    <div
                                      className="bg-[#2F6140] dark:bg-[#5CC486] h-full rounded-full"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#647C6D] dark:text-[#8CB89C]">
                                {model.votes.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Quiet 1-line Attribution */}
        <p className="text-[12px] text-[#647C6D] dark:text-[#8CB89C] text-center pt-2">
          Data sourced from{' '}
          <a
            href="https://artificialanalysis.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
          >
            Artificial Analysis
          </a>{' '}
          and{' '}
          <a
            href="https://huggingface.co/spaces/lmarena-ai/chatbot-arena-leaderboard"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
          >
            LMSYS Chatbot Arena
          </a>
          .
        </p>
      </main>

      <Footer />
    </div>
  );
}
