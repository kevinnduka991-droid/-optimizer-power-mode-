import {Platform} from 'react-native';

export const colors = {
  bg: '#070907',
  surface: '#10130F',
  surfaceRaised: '#171B15',
  line: '#272D24',
  lineBright: '#3A4234',
  lime: '#C9FF3D',
  limeSoft: '#DDFF8A',
  limeDim: '#7E9E26',
  orange: '#FF6B2C',
  orangeSoft: '#FF9B6B',
  text: '#F1F5E9',
  textSoft: '#C5CCBC',
  muted: '#858D7C',
  faint: '#525A4B',
  danger: '#FF4D4D',
  black: '#000000',
  white: '#FFFFFF',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  xxl: 30,
  huge: 42,
};

export const radius = {
  sm: 8,
  md: 14,
  lg: 20,
  pill: 999,
};

export const mono = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export const type = {
  hero: {
    fontFamily: mono,
    fontSize: 58,
    lineHeight: 62,
    fontWeight: '700' as const,
    letterSpacing: -3,
    color: colors.text,
  },
  h1: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '800' as const,
    letterSpacing: -0.8,
    color: colors.text,
  },
  h2: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '700' as const,
    letterSpacing: -0.3,
    color: colors.text,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSoft,
  },
  small: {
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.muted,
  },
  micro: {
    fontFamily: mono,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.2,
    color: colors.muted,
    textTransform: 'uppercase' as const,
  },
  mono: {
    fontFamily: mono,
    color: colors.text,
  },
};

export const shadow = {
  card: {
    shadowColor: colors.black,
    shadowOffset: {width: 0, height: 10},
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 8,
  },
  glow: {
    shadowColor: colors.lime,
    shadowOffset: {width: 0, height: 0},
    shadowOpacity: 0.35,
    shadowRadius: 18,
    elevation: 6,
  },
};

export function levelColor(level: string): string {
  switch (level) {
    case 'critical':
      return colors.orange;
    case 'saver':
      return colors.orangeSoft;
    case 'balanced':
      return colors.lime;
    default:
      return colors.limeSoft;
  }
}

export function levelLabel(level: string): string {
  switch (level) {
    case 'critical':
      return 'RESERVE';
    case 'saver':
      return 'CONSERVE';
    case 'balanced':
      return 'BALANCED';
    default:
      return 'FULL POWER';
  }
}
