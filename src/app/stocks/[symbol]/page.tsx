import React from 'react';
import type { Metadata } from 'next';
import StockTerminalClient from '@/components/StockTerminalClient';

interface StockTerminalPageProps {
  params: Promise<{ symbol: string }>;
}

export async function generateMetadata({ params }: StockTerminalPageProps): Promise<Metadata> {
  const { symbol } = await params;
  const normalized = decodeURIComponent(symbol || '').trim().toUpperCase();
  const display = normalized || 'STOCK';
  return {
    title: `$${display} Stock Chart, News & XGBoost Forecast | LatentSpace`,
    description: `Live interactive chart, 30-day XGBoost forecast cone, Glass-Box decision tree, and multi-source company news for $${display}.`,
  };
}

export default async function StockTerminalPage({ params }: StockTerminalPageProps) {
  const { symbol } = await params;
  const normalized = decodeURIComponent(symbol || '').trim().toUpperCase();
  return <StockTerminalClient symbol={normalized} />;
}
