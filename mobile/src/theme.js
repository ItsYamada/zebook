import { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

const THEME_KEY = 'zebook_theme';

export const lightColors = {
  paper: '#f4efe6',
  surface: '#fbf9f4',
  surfaceAlt: '#ece5d8',
  ink: '#1f1c18',
  inkSoft: '#665e55',
  line: '#e2d9ca',
  teal: '#2c5e4f',
  tealDark: '#20463a',
  tealSoft: '#e4efe9',
  brass: '#c98a2c',
  danger: '#b3261e',
  dangerBg: '#fdeceb',
  warnBg: '#f8eed6',
  warnLine: '#e7cf96',
  readerBg: '#faf6ee',
  readerText: '#27231f',
};

export const darkColors = {
  paper: '#161412',
  surface: '#201d1a',
  surfaceAlt: '#2a2622',
  ink: '#f3ede2',
  inkSoft: '#aba195',
  line: '#342f2a',
  teal: '#5ea38c',
  tealDark: '#78bda6',
  tealSoft: '#1f332c',
  brass: '#e0a744',
  danger: '#f2746b',
  dangerBg: '#361d1b',
  warnBg: '#2e2618',
  warnLine: '#574626',
  readerBg: '#181614',
  readerText: '#eae2d6',
};

// Backward-compatible export for screens that import `colors` statically
export const colors = lightColors;
export const serif = 'serif';
export const coverColors = ['#3d5a80', '#2c5e4f', '#a8452f', '#5b4a8a', '#7a5f12', '#2f4858'];

const ThemeContext = createContext({
  mode: 'light',
  isDark: false,
  colors: lightColors,
  toggleTheme: () => {},
});

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState('light');

  useEffect(() => {
    SecureStore.getItemAsync(THEME_KEY)
      .then((saved) => { if (saved === 'dark' || saved === 'light') setMode(saved); })
      .catch(() => {});
  }, []);

  const toggleTheme = () => {
    setMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      SecureStore.setItemAsync(THEME_KEY, next).catch(() => {});
      return next;
    });
  };

  const value = {
    mode,
    isDark: mode === 'dark',
    colors: mode === 'dark' ? darkColors : lightColors,
    toggleTheme,
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
