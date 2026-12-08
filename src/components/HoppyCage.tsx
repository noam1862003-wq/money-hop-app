/**
 * Stylized gold cage around crazy-Hoppy in Obsession mode.
 * The flipbook's opaque navy backdrop already matches the screen; the cage
 * makes that "box" read as an intentional display case, not a leftover rectangle.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { HOPPY_FRAME_SIZE } from '../../assets/hoppy';
import { colors } from '../theme';

const GOLD = colors.gold;
const GOLD_SOFT = 'rgba(243,213,138,0.9)';
const GOLD_DIM = 'rgba(232,184,74,0.55)';
const GOLD_BAR = 'rgba(232,184,74,0.72)';

export default function HoppyCage({ size, children }: { size: number; children: React.ReactNode }) {
  const innerW = size;
  const innerH = Math.round((size * HOPPY_FRAME_SIZE.height) / HOPPY_FRAME_SIZE.width);
  const padX = 14;
  const padTop = 22;
  const padBot = 20;
  const w = innerW + padX * 2;
  const h = innerH + padTop + padBot;
  const vbW = 180;
  const vbH = Math.round((h / w) * 180);
  const bars = [36, 60, 84, 108, 132, 156];

  return (
    <View style={[styles.box, { width: w, height: h }]} testID="hoppy-cage" pointerEvents="box-none">
      <View style={{ position: 'absolute', left: padX, top: padTop, width: innerW, height: innerH }}>{children}</View>
      <Svg
        width={w}
        height={h}
        viewBox={`0 0 ${vbW} ${vbH}`}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        {/* floor shadow */}
        <Ellipse cx={90} cy={vbH - 14} rx={68} ry={8} fill="rgba(0,0,0,0.28)" />
        {/* base rail */}
        <Rect x={18} y={vbH - 22} width={144} height={8} rx={3} fill={GOLD} />
        <Rect x={14} y={vbH - 16} width={152} height={6} rx={2} fill={GOLD_SOFT} />
        {/* side posts */}
        <Rect x={20} y={42} width={7} height={vbH - 62} rx={3} fill={GOLD} />
        <Rect x={153} y={42} width={7} height={vbH - 62} rx={3} fill={GOLD} />
        {/* arched dome */}
        <Path
          d={`M 20 48 C 20 8, 160 8, 160 48`}
          fill="none"
          stroke={GOLD}
          strokeWidth={5}
          strokeLinecap="round"
        />
        <Path
          d={`M 27 48 C 27 16, 153 16, 153 48`}
          fill="none"
          stroke={GOLD_DIM}
          strokeWidth={2}
        />
        {/* crown ring */}
        <Circle cx={90} cy={14} r={6} fill={GOLD} />
        <Circle cx={90} cy={14} r={2.4} fill={colors.navy} />
        {/* vertical bars in front of Hoppy */}
        {bars.map((x) => (
          <Path
            key={x}
            d={`M ${x} 48 L ${x} ${vbH - 22}`}
            stroke={GOLD_BAR}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        ))}
        {/* mid rail */}
        <Path d={`M 24 48 L 156 48`} stroke={GOLD} strokeWidth={3} strokeLinecap="round" />
        {/* tiny padlock */}
        <Rect x={84} y={vbH - 36} width={12} height={10} rx={2} fill={GOLD} />
        <Path
          d={`M 87 ${vbH - 36} C 87 ${vbH - 44}, 93 ${vbH - 44}, 93 ${vbH - 36}`}
          fill="none"
          stroke={GOLD_SOFT}
          strokeWidth={2}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: 'transparent' },
});
