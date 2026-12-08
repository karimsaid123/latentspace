import React from 'react';
import type { Metadata } from 'next';
import InvestingHubClient from '@/components/InvestingHubClient';

export const metadata: Metadata = {
  title: 'LatentSpace — Tech Stock Intelligence, Interactive Charts & Glass-Box XGBoost Forecasts',
  description:
    'Investing-first tech stock terminal combining 60+ curated global tech & silicon equities, on-demand analysis for any public ticker, multi-source company news, and calibrated Histogram-XGBoost decision trees.',
};

export default function HomePage() {
  return <InvestingHubClient />;
}
