import { createContext, useContext } from 'react';
import type { Theme } from '../lib/theme.ts';

export const ThemeContext = createContext<Theme>('dusk');
export const useTheme = (): Theme => useContext(ThemeContext);
