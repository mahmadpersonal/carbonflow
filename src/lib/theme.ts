import { useEffect, useState } from 'react';

export type WorkspaceTheme = 'light' | 'dark-green';

const THEME_STORAGE_KEY = 'carbonflow_theme';

export function getStoredTheme(): WorkspaceTheme {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'dark-green' ? 'dark-green' : 'light';
  } catch {
    return 'light';
  }
}

export function applyThemeToDocument(theme: WorkspaceTheme): void {
  const root = document.documentElement;
  if (theme === 'dark-green') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function useWorkspaceTheme() {
  const [theme, setTheme] = useState<WorkspaceTheme>(() => getStoredTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark-green' : 'light'));
  };

  return { theme, setTheme, toggleTheme };
}
