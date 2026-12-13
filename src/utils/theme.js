import { useCallback, useEffect, useState } from 'react';

// Tema do app (escuro por padrão). O index.html aplica o atributo antes do
// primeiro paint; aqui só mantemos estado, <html data-theme> e localStorage juntos.
const STORAGE_KEY = 'tracking_theme';
const THEME_COLOR = { dark: '#070b18', light: '#4f46e5' };

const readTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

export function useTheme() {
  const [theme, setTheme] = useState(readTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
    try { localStorage.setItem(STORAGE_KEY, theme); } catch { /* modo privado */ }
  }, [theme]);

  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), []);

  return { theme, toggleTheme };
}
