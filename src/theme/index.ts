import { Platform } from 'react-native';

/** Exact Hoppy flipbook backdrop (sampled from WebP edge pixels): rgb(4, 28, 52). */
export const HOPPY_NAVY = '#041C34';

export const colors = {
  navy: HOPPY_NAVY,
  navyDeep: '#020F1F',
  navy2: '#0A2A4A',
  emerald: '#0B6E4F',
  emeraldDeep: '#063D2E',
  emeraldBright: '#1FBF83',
  gold: '#E8B84A',
  goldSoft: '#F3D58A',
  text: '#F4F7FB',
  textDim: 'rgba(244,247,251,0.68)',
  textFaint: 'rgba(244,247,251,0.42)',
  up: '#2BD47D',
  down: '#FF5C6C',
  flat: '#9AA7B8',
  card: 'rgba(255,255,255,0.07)',
  cardStrong: 'rgba(255,255,255,0.11)',
  border: 'rgba(255,255,255,0.12)',
  goldBorder: 'rgba(232,184,74,0.45)',
  overlay: 'rgba(1,8,18,0.72)',
};

export const fontsFamily = {
  display: 'Outfit-ExtraBold',
  ui: 'Outfit-SemiBold',
};

export const gradients = {
  // Solid Hoppy navy — a teal gradient here made the opaque flipbook look like a rectangle.
  background: [HOPPY_NAVY, HOPPY_NAVY] as const,
  hero: ['rgba(11,110,79,0.55)', 'rgba(4,28,52,0.6)'] as const,
  gold: ['#F3D58A', '#E8B84A', '#C9952B'] as const,
};

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const MAX_WIDTH = 520;

export const fonts = {
  // Tabular figures keep numbers from jumping as they change.
  tabular: { fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
  heavy: Platform.select({ web: '800', default: '800' }) as '800',
};

export function changeColor(delta: number | null | undefined): string {
  if (delta == null || !isFinite(delta) || Math.abs(delta) < 1e-12) return colors.flat;
  return delta > 0 ? colors.up : colors.down;
}
