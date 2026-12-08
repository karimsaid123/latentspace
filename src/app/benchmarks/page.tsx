'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Zap,
  DollarSign,
  ExternalLink,
  ArrowUpDown,
  Trophy,
  ArrowRight,
} from 'lucide-react';
import { getCompanyBrand, CompanyLogo } from '@/components/CompanyBrand';
import { BenchmarkResponse } from '@/types/benchmark';
import {
  VERIFIED_BENCHMARK_SNAPSHOT,
  VERIFIED_SNAPSHOT_UPDATED_AT,
} from '@/lib/benchmark-client';
import { LmsysArenaModel } from '@/lib/lmarena-client';
import Footer from '@/components/Footer';
import ScrollReveal from '@/components/ScrollReveal';
import GlobalHeader from '@/components/GlobalHeader';
import { triggerWindGust } from '@/lib/meadow-world';

type CategoryFilter = 'ALL' | 'Frontier' | 'Open Weights' | 'Specialized';
type TableSortField = 'rank' | 'intelligence' | 'speed' | 'cost' | 'name';

export default function BenchmarksPage() {
  const [data, setData] = useState<BenchmarkResponse | null>(null);
  const [arenaModels, setArenaModels] = useState<LmsysArenaModel[]>([]);
  const [arenaLoading, setArenaLoading] = useState<boolean>(true);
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
        console.error('Failed to load benchmarks, using verified fallback:', err);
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
        console.error('Failed to load LMSYS arena:', err);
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

  const topIntelligenceModel = intelligenceSorted[0];
  const topSpeedModel = speedSorted[0];
  const topCostModel =
    costSorted.find((m) => (m.evaluations.blendedPricePer1M || 0) > 0) || costSorted[0];

  // Dynamic chart scales so high-speed / wide-range models are never clipped
  const chartScales = useMemo(() => {
    const maxIqRaw = Math.max(65, ...models.map((m) => m.evaluations.intelligenceIndex || 0));
    const minIqRaw = Math.min(...models.map((m) => m.evaluations.intelligenceIndex || 0), 28);
    const maxSpeedRaw = Math.max(190, ...models.map((m) => m.evaluations.speedTokensPerSecond || 0));
    const minSpeedRaw = Math.min(...models.map((m) => m.evaluations.speedTokensPerSecond || 0), 20);
    const maxCostRaw = Math.max(14, ...models.map((m) => m.evaluations.blendedPricePer1M || 0));

    const maxSpeed = Math.ceil(maxSpeedRaw / 50) * 50;
    const maxIq = Math.ceil(maxIqRaw / 5) * 5;
    const maxCost = Math.ceil(maxCostRaw / 2) * 2;

    return {
      maxIq,
      minIq: Math.max(0, Math.floor(minIqRaw / 5) * 5),
      maxSpeed,
      minSpeed: Math.max(0, Math.floor(minSpeedRaw / 10) * 10),
      maxCost,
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

  const labHighlights = useMemo(() => {
    const labs = [
      {
        id: 'google',
        name: 'Google DeepMind',
        labFilter: 'Google DeepMind',
        desc: 'Gemini 4 multimodal frontier models & TPU acceleration.',
      },
      {
        id: 'anthropic',
        name: 'Anthropic',
        labFilter: 'Anthropic',
        desc: 'Claude Fable 5.2 & Constitutional AI agent workflows.',
      },
      {
        id: 'openai',
        name: 'OpenAI',
        labFilter: 'OpenAI',
        desc: 'GPT-6.2 Astra & high-throughput reasoning models.',
      },
      {
        id: 'deepseek',
        name: 'DeepSeek',
        labFilter: 'DeepSeek',
        desc: 'DeepSeek R1 / V4 reasoning & efficient open-weights MoE.',
      },
      {
        id: 'xai',
        name: 'SpaceX & xAI',
        labFilter: 'SpaceX & xAI',
        desc: 'Grok 4.7 trained on Colossus supercluster compute.',
      },
      {
        id: 'mistral',
        name: 'Mistral AI',
        labFilter: 'Mistral AI',
        desc: 'Mistral Large 4 MoE & sovereign open architecture.',
      },
      {
        id: 'moonshot',
        name: 'Moonshot AI',
        labFilter: 'Moonshot AI',
        desc: 'Kimi K3.1 Pro & long-context mathematical reasoning.',
      },
    ];

    return labs.map((l) => {
      const topModel = models.find(
        (m) => m.creator.lab === l.labFilter || m.creator.name.toLowerCase().includes(l.id)
      );
      const brand = getCompanyBrand(l.labFilter);
      return {
        ...l,
        brand,
        topModel,
      };
    });
  }, [models]);

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-[#14261B] dark:text-[#EAF6EC]">
      <GlobalHeader active="benchmarks" />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-10 pt-8 pb-24 select-none veld-view-enter space-y-12">
        {/* ─────────────────────────────────────────────────────────────
            HEADER & 3-COLUMN HAIRLINE KPI TELEMETRY STRIP
        ───────────────────────────────────────────────────────────── */}
        <section className="space-y-6 animate-fade-up">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <span className="veld-eyebrow block mb-1.5">
                Artificial Analysis v5 · LMSYS Arena
              </span>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-[#14261B] dark:text-[#EAF6EC]">
                Benchmark Radar
              </h1>
            </div>
            <p className="text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] max-w-md leading-relaxed">
              Independent evaluation of frontier reasoning depth, output speed, and token economics across {models.length} leading models.
            </p>
          </div>

          {/* Hairline Horizontal KPI Strip */}
          <div className="veld-glass veld-cloud-glow grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#163E26]/[0.09] dark:divide-[#8ED29E]/[0.14]">
            {/* Intelligence Leader */}
            <div className="p-6">
              <div className="flex items-center justify-between mb-3">
                <span className="veld-eyebrow flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#5CC486]" />
                  Intelligence Leader
                </span>
                <span className="font-mono text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                  AA v5
                </span>
              </div>
              <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-[#14261B] dark:text-[#EAF6EC]">
                {topIntelligenceModel?.evaluations.intelligenceIndex ?? 65}
                <span className="text-sm font-normal text-[#647C6D] dark:text-[#8CB89C] ml-1">
                  / 100
                </span>
              </div>
              <div className="mt-2 text-[13.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
                {topIntelligenceModel?.name || 'Claude Fable 5.2 (max)'}
              </div>
              <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                {topIntelligenceModel?.creator.name || 'Anthropic'} ·{' '}
                {topIntelligenceModel?.category || 'Frontier'}
              </div>
            </div>

            {/* Speed Leader */}
            <div className="p-6">
              <div className="flex items-center justify-between mb-3">
                <span className="veld-eyebrow flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#C47A1E] dark:text-[#E5B24C]" />
                  Throughput Leader
                </span>
                <span className="font-mono text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                  Median
                </span>
              </div>
              <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-[#14261B] dark:text-[#EAF6EC]">
                {topSpeedModel?.evaluations.speedTokensPerSecond ?? 413}
                <span className="text-sm font-normal text-[#647C6D] dark:text-[#8CB89C] ml-1">
                  tok/s
                </span>
              </div>
              <div className="mt-2 text-[13.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
                {topSpeedModel?.name || 'Muse Ember (max)'}
              </div>
              <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                {topSpeedModel?.creator.name || 'Meta AI'} ·{' '}
                {topSpeedModel?.category || 'Frontier'}
              </div>
            </div>

            {/* Cost Efficiency Leader */}
            <div className="p-6">
              <div className="flex items-center justify-between mb-3">
                <span className="veld-eyebrow flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-[#297B9F] dark:text-[#58B4D4]" />
                  Lowest Cost
                </span>
                <span className="font-mono text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                  Blended / 1M
                </span>
              </div>
              <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-[#14261B] dark:text-[#EAF6EC]">
                ${(topCostModel?.evaluations.blendedPricePer1M ?? 0.2).toFixed(2)}
                <span className="text-sm font-normal text-[#647C6D] dark:text-[#8CB89C] ml-1">
                  / 1M
                </span>
              </div>
              <div className="mt-2 text-[13.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate">
                {topCostModel?.name || 'Claude Haiku 5.5'}
              </div>
              <div className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                {topCostModel?.creator.name || 'Anthropic'} ·{' '}
                {topCostModel?.category || 'Frontier'}
              </div>
            </div>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────────
            SECTION 01: TRI-METRIC COMPARATIVE CHARTS
        ───────────────────────────────────────────────────────────── */}
        <ScrollReveal yOffset={12}>
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 px-1">
              <div>
                <span className="veld-eyebrow block">01 · Comparative Charts</span>
                <h2 className="text-xl font-semibold tracking-[-0.024em] text-[#14261B] dark:text-[#EAF6EC] mt-0.5">
                  Intelligence, Speed &amp; Token Cost
                </h2>
              </div>
              <span className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                Top 10 performers per dimension
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Graph 1: Intelligence */}
              <div className="veld-glass p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13]">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#2F6140] dark:bg-[#5CC486]" />
                      <span className="text-[13.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                        Intelligence Index
                      </span>
                    </div>
                    <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                      Higher is better
                    </span>
                  </div>

                  <div className="space-y-3.5 mt-5">
                    {intelligenceSorted.slice(0, 10).map((m) => {
                      const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                      const percentage = Math.min(
                        100,
                        Math.round((m.evaluations.intelligenceIndex / chartScales.maxIq) * 100)
                      );
                      return (
                        <div key={m.id} className="group">
                          <div className="flex items-center justify-between text-[12px] mb-1.5 gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className="w-4 h-4 rounded-[4px] border flex items-center justify-center p-0.5 shrink-0 bg-white dark:bg-[#132B1F]"
                                style={{ borderColor: brand.borderColor }}
                              >
                                <CompanyLogo brandId={brand.id} className="w-2.5 h-2.5" />
                              </div>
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
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${percentage}%`,
                                backgroundColor: brand.primaryColor || '#2F6140',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 mt-5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex justify-between font-mono tabular-nums text-[10.5px] text-[#647C6D] dark:text-[#8CB89C]">
                  <span>Scale 0–{chartScales.maxIq}</span>
                  <span>Top 10</span>
                </div>
              </div>

              {/* Graph 2: Speed */}
              <div className="veld-glass p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13]">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#297B9F] dark:bg-[#58B4D4]" />
                      <span className="text-[13.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                        Output Speed
                      </span>
                    </div>
                    <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                      Tokens / sec
                    </span>
                  </div>

                  <div className="space-y-3.5 mt-5">
                    {speedSorted.slice(0, 10).map((m) => {
                      const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                      const percentage = Math.min(
                        100,
                        Math.round(
                          (m.evaluations.speedTokensPerSecond / chartScales.maxSpeed) * 100
                        )
                      );
                      return (
                        <div key={m.id} className="group">
                          <div className="flex items-center justify-between text-[12px] mb-1.5 gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className="w-4 h-4 rounded-[4px] border flex items-center justify-center p-0.5 shrink-0 bg-white dark:bg-[#132B1F]"
                                style={{ borderColor: brand.borderColor }}
                              >
                                <CompanyLogo brandId={brand.id} className="w-2.5 h-2.5" />
                              </div>
                              <span className="font-medium text-[#14261B] dark:text-[#EAF6EC] truncate">
                                {m.name}
                              </span>
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC] shrink-0">
                              {m.evaluations.speedTokensPerSecond}{' '}
                              <span className="text-[10px] font-normal text-[#647C6D] dark:text-[#8CB89C]">
                                t/s
                              </span>
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.13] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#297B9F] dark:bg-[#58B4D4] transition-all duration-500"
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 mt-5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex justify-between font-mono tabular-nums text-[10.5px] text-[#647C6D] dark:text-[#8CB89C]">
                  <span>Scale 0–{chartScales.maxSpeed} tok/s</span>
                  <span>Top 10</span>
                </div>
              </div>

              {/* Graph 3: Blended Cost */}
              <div className="veld-glass p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13]">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#C47A1E] dark:bg-[#E5B24C]" />
                      <span className="text-[13.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                        Blended Cost
                      </span>
                    </div>
                    <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                      Lower is better
                    </span>
                  </div>

                  <div className="space-y-3.5 mt-5">
                    {costSorted.slice(0, 10).map((m) => {
                      const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                      const cost = m.evaluations.blendedPricePer1M || 0;
                      const percentage = Math.min(
                        100,
                        Math.round((cost / chartScales.maxCost) * 100)
                      );
                      const barColor =
                        cost < 2 ? '#2C734B' : cost < 8 ? '#C47A1E' : '#C24B30';
                      return (
                        <div key={m.id} className="group">
                          <div className="flex items-center justify-between text-[12px] mb-1.5 gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className="w-4 h-4 rounded-[4px] border flex items-center justify-center p-0.5 shrink-0 bg-white dark:bg-[#132B1F]"
                                style={{ borderColor: brand.borderColor }}
                              >
                                <CompanyLogo brandId={brand.id} className="w-2.5 h-2.5" />
                              </div>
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
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${Math.max(5, percentage)}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 mt-5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex justify-between font-mono tabular-nums text-[10.5px] text-[#647C6D] dark:text-[#8CB89C]">
                  <span>Scale $0–${chartScales.maxCost} / 1M</span>
                  <span>Most efficient</span>
                </div>
              </div>
            </div>
          </section>
        </ScrollReveal>

        {/* ─────────────────────────────────────────────────────────────
            SECTION 02: 2D PARETO EFFICIENCY FRONTIER (Deep Velvet Pine)
        ───────────────────────────────────────────────────────────── */}
        <ScrollReveal yOffset={12}>
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 px-1">
              <div>
                <span className="veld-eyebrow block">02 · Pareto Frontier</span>
                <h2 className="text-xl font-semibold tracking-[-0.024em] text-[#14261B] dark:text-[#EAF6EC] mt-0.5">
                  Intelligence vs. Output Speed
                </h2>
              </div>
              <span className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
                Click any model node to inspect metrics
              </span>
            </div>

            <div className="veld-instrument p-5 sm:p-7">
              <div className="relative w-full h-[410px] rounded-[14px] border border-[#8ED29E]/[0.14] bg-[#0B1912]/70 p-4 overflow-hidden">
                {/* Quadrant Guidelines */}
                <div className="absolute top-0 bottom-0 left-1/2 w-px border-r border-dashed border-[#8ED29E]/[0.18]" />
                <div className="absolute left-0 right-0 top-1/2 h-px border-b border-dashed border-[#8ED29E]/[0.18]" />

                {/* Quadrant Labels */}
                <div className="absolute top-3 left-4 font-mono text-[10px] uppercase tracking-[0.08em] text-[#8CB89C]/75">
                  Frontier Heavyweights
                </div>
                <div className="absolute top-3 right-4 font-mono text-[10px] uppercase tracking-[0.08em] text-[#72C8A4] text-right">
                  High IQ &amp; High Speed
                </div>
                <div className="absolute bottom-3 left-4 font-mono text-[10px] uppercase tracking-[0.08em] text-[#8CB89C]/65">
                  Specialized Reasoning
                </div>
                <div className="absolute bottom-3 right-4 font-mono text-[10px] uppercase tracking-[0.08em] text-[#8CB89C]/75 text-right">
                  High-Throughput Engines
                </div>

                {/* Plotted Models (padded IQ/Speed domain + deterministic cluster label de-overlap) */}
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
                          className={`w-7 h-7 rounded-[9px] border flex items-center justify-center p-1 bg-[#F7FCF8] shadow-md transition-all ${
                            isSelected
                              ? 'ring-2 ring-[#6EA456] border-[#6EA456]'
                              : 'border-[#8ED29E]/40'
                          }`}
                        >
                          <CompanyLogo brandId={brand.id} className="w-4 h-4" />
                        </div>

                        {/* Tooltip */}
                        <div
                          className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2 ${
                            isSelected ? 'flex' : 'hidden group-hover:flex'
                          } flex-col items-center pointer-events-none z-50 whitespace-nowrap animate-fade-in`}
                        >
                          <div className="rounded-[10px] bg-[#132B1F] text-[#EAF6EC] border border-[#8ED29E]/30 px-3 py-1.5 shadow-canopy flex flex-col gap-0.5">
                            <span className="text-[11.5px] font-semibold">{m.name}</span>
                            <div className="flex items-center gap-2 font-mono tabular-nums text-[10.5px] text-[#B7D3BF]">
                              <span>IQ {m.evaluations.intelligenceIndex}</span>
                              <span>·</span>
                              <span>{m.evaluations.speedTokensPerSecond} t/s</span>
                              <span>·</span>
                              <span>${m.evaluations.blendedPricePer1M?.toFixed(2)}/1M</span>
                            </div>
                          </div>
                        </div>

                        <span
                          className={`absolute ${labelClass} font-mono text-[9.5px] text-[#CBEAD3]/90 whitespace-nowrap bg-[#0B1912]/85 px-1.5 rounded-[4px] pointer-events-none`}
                        >
                          {m.slug.split('-')[0]}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>

              <div className="flex flex-wrap justify-between items-center pt-4 gap-3 font-mono text-[11px] text-[#8CB89C]">
                <span>X-Axis: Output speed (tokens/sec) →</span>
                <span>↑ Y-Axis: Intelligence index</span>
              </div>
            </div>
          </section>
        </ScrollReveal>

        {/* ─────────────────────────────────────────────────────────────
            SECTION 03: FRONTIER LAB HEAD-TO-HEAD
        ───────────────────────────────────────────────────────────── */}
        <ScrollReveal yOffset={12}>
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 px-1">
              <div>
                <span className="veld-eyebrow block">03 · Lab Breakdown</span>
                <h2 className="text-xl font-semibold tracking-[-0.024em] text-[#14261B] dark:text-[#EAF6EC] mt-0.5">
                  Frontier Lab Flagships
                </h2>
              </div>
              <span className="text-[12px] text-[#647C6D] dark:text-[#8CB89C] tabular-nums">
                {labHighlights.length} research labs
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {labHighlights.map((lab) => {
                const model = lab.topModel;
                return (
                  <div
                    key={lab.id}
                    className="veld-glass p-6 flex flex-col justify-between transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
                  >
                    <div>
                      <div className="flex items-center gap-3 pb-4 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.13]">
                        <div
                          className="w-8 h-8 rounded-[9px] border flex items-center justify-center p-1 shrink-0"
                          style={{
                            borderColor: lab.brand.borderColor,
                            backgroundColor: lab.brand.bgTint,
                          }}
                        >
                          <CompanyLogo brandId={lab.brand.id} className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-[16px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC] leading-tight">
                            {lab.name}
                          </h3>
                          <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                            Verified Frontier Lab
                          </span>
                        </div>
                      </div>

                      <p className="text-[13px] text-[#3D5546] dark:text-[#A4C2AF] my-3.5 leading-relaxed">
                        {lab.desc}
                      </p>

                      {model && (
                        <div className="veld-well p-3.5 space-y-2 text-[12px]">
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[#647C6D] dark:text-[#8CB89C]">Flagship</span>
                            <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate max-w-[170px]">
                              {model.name}
                            </span>
                          </div>
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[#647C6D] dark:text-[#8CB89C]">Intelligence</span>
                            <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                              {model.evaluations.intelligenceIndex} / 100
                            </span>
                          </div>
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[#647C6D] dark:text-[#8CB89C]">Speed</span>
                            <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                              {model.evaluations.speedTokensPerSecond} tok/s
                            </span>
                          </div>
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[#647C6D] dark:text-[#8CB89C]">Blended Cost</span>
                            <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                              ${model.evaluations.blendedPricePer1M?.toFixed(2)} / 1M
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-4 mt-4 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex justify-end">
                      <Link
                        href={`/news?lab=${encodeURIComponent(lab.labFilter)}`}
                        className="text-[12.5px] font-semibold text-[#1F5134] dark:text-[#72C8A4] hover:underline inline-flex items-center gap-1"
                      >
                        <span>View lab dispatches</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </ScrollReveal>

        {/* ─────────────────────────────────────────────────────────────
            SECTION 04: COMPLETE VERIFIED TELEMETRY TABLE
        ───────────────────────────────────────────────────────────── */}
        <ScrollReveal yOffset={12}>
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-1">
              <div>
                <span className="veld-eyebrow block">04 · Full Table</span>
                <h2 className="text-xl font-semibold tracking-[-0.024em] text-[#14261B] dark:text-[#EAF6EC] mt-0.5">
                  All Evaluated Models
                </h2>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(['ALL', 'Frontier', 'Open Weights', 'Specialized'] as CategoryFilter[]).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat);
                        triggerWindGust({
                          xNorm: 0.6,
                          yNorm: 0.92,
                          strength: 0.45,
                          direction: 1,
                          tint: 'emerald',
                        });
                      }}
                      className={
                        categoryFilter === cat ? 'veld-chip veld-chip-active' : 'veld-chip'
                      }
                    >
                      {cat === 'ALL' ? 'All Categories' : cat}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="veld-glass overflow-x-auto veld-scroll">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15] text-[11px] font-semibold uppercase tracking-[0.06em] text-[#4D6B59] dark:text-[#8CB89C] select-none">
                    <th
                      onClick={() => toggleSort('rank')}
                      className="py-3.5 px-5 cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        Rank <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th
                      onClick={() => toggleSort('name')}
                      className="py-3.5 px-4 cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        Model <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th className="py-3.5 px-4">Creator</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th
                      onClick={() => toggleSort('intelligence')}
                      className="py-3.5 px-4 cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC] text-right"
                    >
                      <span className="inline-flex items-center justify-end gap-1.5">
                        Intelligence <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th
                      onClick={() => toggleSort('speed')}
                      className="py-3.5 px-4 cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC] text-right"
                    >
                      <span className="inline-flex items-center justify-end gap-1.5">
                        Speed <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th
                      onClick={() => toggleSort('cost')}
                      className="py-3.5 px-5 cursor-pointer hover:text-[#14261B] dark:hover:text-[#EAF6EC] text-right"
                    >
                      <span className="inline-flex items-center justify-end gap-1.5">
                        Cost / 1M <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.11]">
                  {tableSortedModels.map((m) => {
                    const brand = getCompanyBrand(m.creator.lab || m.creator.name);
                    return (
                      <tr
                        key={m.id}
                        className="hover:bg-[#E2F2E3]/45 dark:hover:bg-[#1B422A]/35 transition-colors"
                      >
                        <td className="py-3.5 px-5 font-mono tabular-nums font-semibold text-[#4D6B59] dark:text-[#8CB89C]">
                          {m.metrics.rank.toString().padStart(2, '0')}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div
                              className="w-5 h-5 rounded-[5px] border flex items-center justify-center p-0.5 shrink-0 bg-white dark:bg-[#132B1F]"
                              style={{ borderColor: brand.borderColor }}
                            >
                              <CompanyLogo brandId={brand.id} className="w-3 h-3" />
                            </div>
                            <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                              {m.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#3D5546] dark:text-[#A4C2AF]">
                          {m.creator.name}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="veld-chip py-0.5 px-2 text-[11px] pointer-events-none">
                            {m.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                          {m.evaluations.intelligenceIndex}
                          <span className="text-[11px] font-normal text-[#647C6D] dark:text-[#8CB89C]">
                            {' '}
                            / 100
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-[#14261B] dark:text-[#EAF6EC]">
                          {m.evaluations.speedTokensPerSecond}{' '}
                          <span className="text-[11px] font-normal text-[#647C6D] dark:text-[#8CB89C]">
                            tok/s
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono tabular-nums font-medium text-[#14261B] dark:text-[#EAF6EC]">
                          ${m.evaluations.blendedPricePer1M?.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </ScrollReveal>

        {/* ─────────────────────────────────────────────────────────────
            SECTION 05: LMSYS CHATBOT ARENA
        ───────────────────────────────────────────────────────────── */}
        <ScrollReveal yOffset={12}>
          <section className="veld-glass p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] gap-4 mb-5">
              <div>
                <div className="veld-eyebrow flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-[#C47A1E] dark:text-[#E5B24C]" />
                  <span>LMSYS Chatbot Arena</span>
                </div>
                <h2 className="text-xl font-semibold tracking-[-0.024em] text-[#14261B] dark:text-[#EAF6EC] mt-1">
                  Crowdsourced Elo Leaderboard
                </h2>
                <p className="text-[13px] text-[#3D5546] dark:text-[#A4C2AF] mt-1 max-w-2xl">
                  Blind pairwise evaluations from over 1,000,000 human chat comparisons via the Hugging Face Datasets API.
                </p>
              </div>

              <a
                href="https://huggingface.co/spaces/lmarena-ai/chatbot-arena-leaderboard"
                target="_blank"
                rel="noopener noreferrer"
                className="veld-btn veld-btn-sm shrink-0 self-start sm:self-auto"
              >
                <span>Hugging Face Arena</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {arenaLoading ? (
              <div className="py-12 text-center veld-eyebrow">Loading LMSYS Arena data…</div>
            ) : (
              <div className="overflow-x-auto veld-scroll">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15] text-[11px] font-semibold uppercase tracking-[0.06em] text-[#4D6B59] dark:text-[#8CB89C]">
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
                          <td className="py-3 px-4 font-mono tabular-nums">
                            {model.rank <= 3 ? (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-[7px] bg-[#DFF0E4] dark:bg-[#1B422A] text-[#154027] dark:text-[#72C8A4] border border-[#2F6140]/25 font-semibold text-[11px]">
                                {model.rank}
                              </span>
                            ) : (
                              <span className="font-medium text-[#647C6D] dark:text-[#8CB89C]">
                                #{model.rank}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                            {model.modelName}
                          </td>
                          <td className="py-3 px-4">
                            <span className="veld-chip py-0.5 px-2 text-[11px] pointer-events-none">
                              {model.organization}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono tabular-nums font-semibold text-[#14261B] dark:text-[#EAF6EC] w-11">
                                {model.elo}
                              </span>
                              <div className="flex-1 rounded-full bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.14] h-1.5 overflow-hidden">
                                <div
                                  className="bg-[#2F6140] dark:bg-[#5CC486] h-full rounded-full transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4D6B59] dark:text-[#8CB89C]">
                            {model.votes.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </ScrollReveal>

        {/* ─────────────────────────────────────────────────────────────
            SECTION 06: ATTRIBUTION
        ───────────────────────────────────────────────────────────── */}
        <ScrollReveal yOffset={12}>
          <section className="veld-glass p-6 sm:p-7">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-1.5 max-w-2xl">
                <span className="veld-eyebrow block">Data Attribution &amp; Methodology</span>
                <p className="text-[13px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed">
                  Intelligence scores, throughput, and token pricing are sourced from{' '}
                  <strong className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    Artificial Analysis
                  </strong>
                  . Human preference Elo ratings are ingested from{' '}
                  <strong className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    LMSYS Chatbot Arena
                  </strong>{' '}
                  via the Hugging Face Datasets Server API.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <a
                  href="https://artificialanalysis.ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="veld-btn veld-btn-sm"
                >
                  <span>Artificial Analysis</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href="https://huggingface.co/spaces/lmarena-ai/chatbot-arena-leaderboard"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="veld-btn veld-btn-sm"
                >
                  <span>LMSYS Arena</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </section>
        </ScrollReveal>
      </main>

      <Footer />
    </div>
  );
}
