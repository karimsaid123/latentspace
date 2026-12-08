'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Sun, Moon } from 'lucide-react';
import { triggerWindGust } from '@/lib/meadow-world';

const emptySubscribe = () => () => {};

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const isMounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  useEffect(() => {
    const saved = localStorage.getItem('latentspace-theme');
    const isDark = saved === 'dark';

    if (isDark) {
      document.documentElement.classList.add('dark');
      setTheme('dark');
    } else {
      document.documentElement.classList.remove('dark');
      setTheme('light');
    }
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    try {
      localStorage.setItem('latentspace-theme', nextTheme);
    } catch {
      // Ignore storage quota errors
    }

    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    triggerWindGust({
      xNorm: 0.9,
      yNorm: 0.14,
      strength: 0.85,
      direction: -1,
      tint: nextTheme === 'dark' ? 'alpine' : 'sunlit',
    });
  };

  if (!isMounted) {
    return (
      <button
        type="button"
        aria-label="Toggle theme"
        className={`veld-btn veld-btn-sm !w-8 !px-0 opacity-70 ${className}`}
      >
        <Moon className="w-3.5 h-3.5 text-[#3D5546] dark:text-[#B7D3BF]" />
      </button>
    );
  }

  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${isDark ? 'Sunlit Meadow (light)' : 'Midnight Pine (dark)'} theme`}
      title={isDark ? 'Switch to Sunlit Meadow (light)' : 'Switch to Midnight Pine (dark)'}
      className={`veld-btn veld-btn-sm !w-8 !px-0 select-none ${className}`}
    >
      {isDark ? (
        <Sun className="w-3.5 h-3.5 text-[#E5B24C]" />
      ) : (
        <Moon className="w-3.5 h-3.5 text-[#2F6140]" />
      )}
    </button>
  );
}
