'use client';

import { useState, useEffect, useCallback } from 'react';

export const THEME_STORAGE_KEY = 'agent_ai_theme';
const THEME_CHANGE_EVENT = 'agent-ai-theme-change';

export function getStoredTheme() {
  if (typeof window === 'undefined') return 'light';
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = next;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', next === 'dark' ? '#1b1b1a' : '#faf9f6');
    }
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: next }));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function useThemeMode() {
  const [theme, setThemeState] = useState('light');

  useEffect(() => {
    const sync = () => {
      const stored = getStoredTheme();
      setThemeState(stored);
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = stored;
      }
    };
    sync();
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setTheme = useCallback((nextTheme) => {
    const applied = applyTheme(nextTheme);
    setThemeState(applied);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(getStoredTheme() === 'dark' ? 'light' : 'dark');
  }, [setTheme]);

  return { theme, setTheme, toggleTheme };
}

