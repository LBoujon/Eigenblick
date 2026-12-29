import {
  DARK_DEFAULTS,
  getResolvedPalette,
  LIGHT_DEFAULTS,
  resolveEffectiveTheme,
  SHARED_DARK_THEME_PRESETS,
  SHARED_LIGHT_THEME_PRESETS,
  type CustomThemes,
  type ThemePalette,
  type ThemePreset,
} from 'chem-core/themes';

export type { CustomThemes, ThemePalette, ThemePreset };
export { DARK_DEFAULTS, getResolvedPalette, LIGHT_DEFAULTS, resolveEffectiveTheme };

export const DARK_THEME_PRESETS: ThemePreset[] = [
  { id: 'eigenblick-indigo', nameEs: 'Eigenblick Índigo', nameEn: 'Eigenblick Indigo', palette: {} },
  ...SHARED_DARK_THEME_PRESETS,
];

export const LIGHT_THEME_PRESETS: ThemePreset[] = [
  { id: 'eigenblick-light', nameEs: 'Eigenblick Claro', nameEn: 'Eigenblick Light', palette: {} },
  ...SHARED_LIGHT_THEME_PRESETS,
];
