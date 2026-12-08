import React, { useId, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop, Circle } from 'react-native-svg';

type Props = { values: number[]; color: string; height?: number; strokeWidth?: number; fill?: boolean; dot?: boolean };

export default function Sparkline({ values, color, height = 48, strokeWidth = 2, fill = true, dot = true }: Props) {
  const [w, setW] = useState(0);
  const id = 'sp' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const geom = useMemo(() => {
    if (w <= 0 || values.length < 2) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const pad = strokeWidth + 2;
    const pts = values.map((v, i) => [
      (i / (values.length - 1)) * (w - pad * 2) + pad,
      pad + (1 - (v - min) / span) * (height - pad * 2),
    ]);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${height} L${pts[0][0].toFixed(1)},${height} Z`;
    return { line, area, last: pts[pts.length - 1] };
  }, [w, values, height, strokeWidth]);

  return (
    <View style={{ height, width: '100%', direction: 'ltr' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {geom && (
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.35} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {fill && <Path d={geom.area} fill={`url(#${id})`} />}
          <Path d={geom.line} stroke={color} strokeWidth={strokeWidth} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {dot && <Circle cx={geom.last[0]} cy={geom.last[1]} r={strokeWidth + 1.5} fill={color} />}
        </Svg>
      )}
    </View>
  );
}
