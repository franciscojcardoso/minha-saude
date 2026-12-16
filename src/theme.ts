import { createTheme, type MantineColorsTuple } from '@mantine/core';

const saudeTeal: MantineColorsTuple = [
  '#e6f7f4',
  '#ccece6',
  '#99d9cd',
  '#66c6b4',
  '#33b39b',
  '#009a7e',
  '#007862',
  '#00604f',
  '#004a3d',
  '#00352b',
];

export type AccentKey = 'saude' | 'blue' | 'indigo' | 'violet' | 'orange' | 'gray';
export type ColorSchemePref = 'light' | 'dark';

export type AppearancePrefs = {
  accent: AccentKey;
  colorScheme: ColorSchemePref;
};

export const ACCENT_OPTIONS: { key: AccentKey; label: string; hex: string }[] = [
  { key: 'saude', label: 'Verde Saúde', hex: '#007862' },
  { key: 'blue', label: 'Azul Clínico', hex: '#228be6' },
  { key: 'indigo', label: 'Índigo', hex: '#4c6ef5' },
  { key: 'violet', label: 'Roxo', hex: '#7950f2' },
  { key: 'orange', label: 'Coral', hex: '#f76707' },
  { key: 'gray', label: 'Grafite', hex: '#495057' },
];

const PREFS_KEY = 'minha_saude_prefs_v1';

export function loadAppearancePrefs(): AppearancePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { accent: 'saude', colorScheme: 'light' };
    const parsed = JSON.parse(raw) as Partial<AppearancePrefs>;
    const validAccent = ACCENT_OPTIONS.some((o) => o.key === parsed.accent)
      ? (parsed.accent as AccentKey)
      : 'saude';
    const validScheme: ColorSchemePref = parsed.colorScheme === 'dark' ? 'dark' : 'light';
    return { accent: validAccent, colorScheme: validScheme };
  } catch {
    return { accent: 'saude', colorScheme: 'light' };
  }
}

export function saveAppearancePrefs(prefs: AppearancePrefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export function getAccentHex(accent: AccentKey): string {
  return ACCENT_OPTIONS.find((o) => o.key === accent)?.hex ?? '#007862';
}

export function buildAppTheme(accent: AccentKey) {
  return createTheme({
    primaryColor: accent,
    primaryShade: 6,
    colors: {
      saude: saudeTeal,
    },
    fontFamily:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    headings: {
      fontFamily:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      fontWeight: '700',
    },
    defaultRadius: 'md',
    components: {
      Card: {
        defaultProps: {
          withBorder: true,
          radius: 'md',
          padding: 'lg',
        },
      },
      Button: {
        defaultProps: {
          radius: 'md',
        },
      },
      Select: {
        defaultProps: {
          radius: 'md',
          checkIconPosition: 'right',
          allowDeselect: false,
        },
      },
      TextInput: {
        defaultProps: {
          radius: 'md',
        },
      },
      Textarea: {
        defaultProps: {
          radius: 'md',
        },
      },
      Modal: {
        defaultProps: {
          radius: 'md',
          centered: true,
        },
      },
    },
  });
}
