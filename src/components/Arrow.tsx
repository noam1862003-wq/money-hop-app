import React from 'react';
import { Text } from 'react-native';
import { changeColor } from '../theme';

/** ▲ / ▼ / • colored by the sign of `delta`. */
export default function Arrow({ delta, size = 13 }: { delta: number | null | undefined; size?: number }) {
  const sym = delta == null || Math.abs(delta) < 1e-12 ? '•' : delta > 0 ? '▲' : '▼';
  return <Text style={{ color: changeColor(delta), fontSize: size }}>{sym}</Text>;
}
