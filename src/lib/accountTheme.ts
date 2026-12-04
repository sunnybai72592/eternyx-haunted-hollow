import { useEffect, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { themeAccountKey, readSurfaceTheme, writeSurfaceTheme, isSurfaceTheme } from './accountThemePreference.mjs';

export type AccountTheme = 'cyberpunk' | 'dark' | 'matrix';

export function normalizeAccountTheme(value: unknown): AccountTheme {
  return value === 'dark' || value === 'matrix' ? value : 'cyberpunk';
}

/** Apply the signed-in user's saved theme to the document root. */
export function applyAccountTheme(value: unknown): AccountTheme {
  const theme = normalizeAccountTheme(value);
  const root = document.documentElement;

  root.classList.toggle('dark', theme === 'dark');
  root.dataset.eterTheme = theme;
  root.style.colorScheme = 'dark';

  return theme;
}

const THEME_EVENT = 'eternyx:surface-theme-changed';
let temporary: { key: string; theme: AccountTheme } | undefined;
function browserStorage(): Storage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}

/** Local choice wins over a legacy server preference, but only for its owner. */
export function useAccountThemePreference() {
  const { isAuthenticated, user, session, profile } = useAuthStore();
  const key = themeAccountKey(isAuthenticated, user?.id, session?.user?.id);
  const fallback = key && profile?.user_id === user?.id ? profile?.preferences?.theme : undefined;
  const [, refresh] = useState(0);
  const theme = normalizeAccountTheme(readSurfaceTheme(browserStorage(), key, fallback, temporary));

  useEffect(() => {
    const update = () => refresh(value => value + 1);
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) {
        if (temporary?.key === key) temporary = undefined;
        update();
      }
    };
    window.addEventListener(THEME_EVENT, update);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, update);
      window.removeEventListener('storage', onStorage);
    };
  }, [key]);

  function chooseTheme(next: AccountTheme): 'saved' | 'temporary' | 'unavailable' {
    const current = useAuthStore.getState();
    if (!key || key !== themeAccountKey(current.isAuthenticated, current.user?.id, current.session?.user?.id) || !isSurfaceTheme(next)) return 'unavailable';
    const saved = writeSurfaceTheme(browserStorage(), key, next);
    temporary = saved ? undefined : { key, theme: next };
    window.dispatchEvent(new Event(THEME_EVENT));
    return saved ? 'saved' : 'temporary';
  }

  return { theme, chooseTheme, available: Boolean(key) };
}
