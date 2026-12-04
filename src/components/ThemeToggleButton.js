'use client';

import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useThemeMode } from '@/lib/theme';

export default function ThemeToggleButton({ className = 'icon-ghost-btn' }) {
  const { theme, toggleTheme } = useThemeMode();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      className={className}
      onClick={toggleTheme}
      title={isDark ? 'Ganti ke Light Mode' : 'Ganti ke Dark Mode'}
      aria-label={isDark ? 'Ganti ke Light Mode' : 'Ganti ke Dark Mode'}
    >
      {isDark ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}

