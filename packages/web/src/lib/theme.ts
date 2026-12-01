import tokens from '../tokens.json';

export type Theme = keyof typeof tokens;
export type Tokens = (typeof tokens)['dusk'];

const KEY = 'codecity-theme';

export function savedTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === 'dusk' || saved === 'day') return saved;
  return matchMedia('(prefers-color-scheme: light)').matches ? 'day' : 'dusk';
}

export function applyTheme(theme: Theme, remember = false): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(tokens[theme])) root.style.setProperty(`--${name}`, value);
  root.dataset.theme = theme;
  root.style.colorScheme = theme === 'dusk' ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', tokens[theme].ground);
  if (remember) localStorage.setItem(KEY, theme);
}

export const tokensOf = (theme: Theme): Tokens => tokens[theme];

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
