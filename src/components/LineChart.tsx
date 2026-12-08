import React, { useEffect, useId, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import type { Point } from '../api/rates';
import { colors, fonts } from '../theme';
import { fmtDate, fmtRate } from '../utils/format';
import { tapThrottled } from '../utils/haptics';

type Props = {
  data: Point[];
  color: string;
  locale: string;
  height?: number;
  /** Changes when the pair or range changes — the only automatic scrub reset. */
  seriesKey: string;
  /** Bump this (e.g. when the user taps “Latest”) to clear the scrub. */
  resetKey?: number;
  onScrub?: (p: Point | null) => void;
};

const PAD_TOP = 18;
const PAD_BOTTOM = 26;
const PAD_RIGHT = 56;

/** Monotone cubic interpolation (Fritsch–Carlson) → smooth path without overshoot. */
function monotonePath(pts: [number, number][]): string {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    m.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1));
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) t.push(0);
    else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      t.push((w1 + w2) / (w1 / m[i - 1] + w2 / m[i]));
    }
  }
  t.push(m[n - 2]);
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${(pts[i][0] + h).toFixed(2)},${(pts[i][1] + t[i] * h).toFixed(2)} ${(pts[i + 1][0] - h).toFixed(2)},${(
      pts[i + 1][1] -
      t[i + 1] * h
    ).toFixed(2)} ${pts[i + 1][0].toFixed(2)},${pts[i + 1][1].toFixed(2)}`;
  }
  return d;
}

export default function LineChart({ data, color, locale, height = 240, seriesKey, resetKey = 0, onScrub }: Props) {
  const [w, setW] = useState(0);
  // -1 = "latest". Kept in a shared value so parent re-renders cannot snap the dot back.
  const idxSV = useSharedValue(-1);
  const [idx, setIdx] = useState(-1);
  const gradId = 'lc' + useId().replace(/[^a-zA-Z0-9]/g, '');

  const plotW = Math.max(0, w - PAD_RIGHT);
  const plotH = height - PAD_TOP - PAD_BOTTOM;

  const geom = useMemo(() => {
    if (plotW <= 0 || data.length < 2) return null;
    const vals = data.map((p) => p.value);
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    const span0 = max - min || Math.abs(max) * 0.01 || 1;
    min -= span0 * 0.08;
    max += span0 * 0.08;
    const span = max - min;
    const pts: [number, number][] = data.map((p, i) => [
      (i / (data.length - 1)) * plotW,
      PAD_TOP + (1 - (p.value - min) / span) * plotH,
    ]);
    const line = monotonePath(pts);
    const area = `${line} L${plotW.toFixed(2)},${PAD_TOP + plotH} L0,${PAD_TOP + plotH} Z`;
    const ticks = [0, 0.5, 1].map((f) => ({ y: PAD_TOP + f * plotH, v: max - f * span }));
    return { pts, line, area, ticks };
  }, [data, plotW, plotH]);

  const dataRef = React.useRef(data);
  dataRef.current = data;
  const plotWRef = React.useRef(plotW);
  plotWRef.current = plotW;
  const onScrubRef = React.useRef(onScrub);
  onScrubRef.current = onScrub;

  const publish = (i: number) => {
    setIdx(i);
    const arr = dataRef.current;
    if (i < 0 || i >= arr.length) onScrubRef.current?.(null);
    else onScrubRef.current?.(arr[i]);
  };

  const pickFromX = (x: number) => {
    const arr = dataRef.current;
    const pw = plotWRef.current;
    if (arr.length < 2 || pw <= 0) return;
    const i = Math.max(0, Math.min(arr.length - 1, Math.round((x / pw) * (arr.length - 1))));
    if (i !== idxSV.value) {
      idxSV.value = i;
      publish(i);
      tapThrottled('select'); // PERF (2.1.0): a fast drag used to fire one haptic per data point
    }
  };

  // Reset only when the user changes the range or the currency pair.
  useEffect(() => {
    idxSV.value = -1;
    setIdx(-1);
    onScrubRef.current?.(null);
  }, [seriesKey, resetKey, idxSV]);

  const pan = Gesture.Pan()
    .activeOffsetX([-6, 6])
    .failOffsetY([-18, 18])
    .onBegin((e) => {
      runOnJS(pickFromX)(e.x);
    })
    .onUpdate((e) => {
      runOnJS(pickFromX)(e.x);
    });
  // onEnd intentionally does nothing — the dot stays where it was released.

  const tapG = Gesture.Tap().onEnd((e) => {
    runOnJS(pickFromX)(e.x);
  });

  const gesture = Gesture.Simultaneous(pan, tapG);

  const sel = idx >= 0 && geom && idx < geom.pts.length ? geom.pts[idx] : null;
  const last = geom ? geom.pts[geom.pts.length - 1] : null;
  const tipW = 132;
  const tipLeft = sel ? Math.max(0, Math.min(plotW - tipW, sel[0] - tipW / 2)) : 0;

  const dotStyle = useAnimatedStyle(() => {
    const i = idxSV.value;
    const pts = geom?.pts;
    if (!pts || pts.length < 2 || i < 0) return { opacity: 0 };
    const use = Math.max(0, Math.min(pts.length - 1, i));
    const [x, y] = pts[use];
    return {
      opacity: 1,
      transform: [{ translateX: x - 10 }, { translateY: y - 10 }],
      // visual size handled by children
      width: 20,
      height: 20,
    };
  }, [geom]);

  const lineStyle = useAnimatedStyle(() => {
    const i = idxSV.value;
    const pts = geom?.pts;
    if (!pts || i < 0) return { opacity: 0 };
    const use = Math.max(0, Math.min(pts.length - 1, i));
    return {
      opacity: 1,
      transform: [{ translateX: pts[use][0] }],
    };
  }, [geom]);

  // When not scrubbing, show a static last-point halo in SVG; when scrubbing, the
  // animated overlay is the source of truth (no React re-render needed to move it).
  return (
    <View style={[styles.wrap, { height }]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {geom && (
        <>
          <Svg width={w} height={height}>
            <Defs>
              <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.42} />
                <Stop offset="0.65" stopColor={color} stopOpacity={0.08} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {geom.ticks.map((tk, i) => (
              <Line
                key={i}
                x1={0}
                x2={plotW}
                y1={tk.y}
                y2={tk.y}
                stroke="rgba(255,255,255,0.10)"
                strokeWidth={1}
                strokeDasharray="4,6"
              />
            ))}
            <Path d={geom.area} fill={`url(#${gradId})`} />
            <Path d={geom.line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {last && idx < 0 && (
              <>
                <Circle cx={last[0]} cy={last[1]} r={9} fill={color} opacity={0.25} />
                <Circle cx={last[0]} cy={last[1]} r={4.5} fill={color} stroke={colors.navy} strokeWidth={1.5} />
              </>
            )}
          </Svg>

          {geom.ticks.map((tk, i) => (
            <Text key={i} style={[styles.yLabel, { top: tk.y - 8, left: plotW + 6 }]} numberOfLines={1}>
              {fmtRate(tk.v, locale)}
            </Text>
          ))}
          <Text style={[styles.xLabel, { left: 0 }]}>{fmtDate(data[0].date, locale, false)}</Text>
          <Text style={[styles.xLabel, { left: plotW / 2 - 40, width: 80, textAlign: 'center' }]}>
            {fmtDate(data[Math.floor((data.length - 1) / 2)].date, locale, false)}
          </Text>
          <Text style={[styles.xLabel, { left: plotW - 80, width: 80, textAlign: 'right' }]}>
            {fmtDate(data[data.length - 1].date, locale, false)}
          </Text>

          {sel && idx >= 0 && (
            <View
              pointerEvents="none"
              style={[styles.tip, { left: tipLeft, width: tipW, top: sel[1] < PAD_TOP + 56 ? sel[1] + 14 : sel[1] - 56 }]}
            >
              <Text style={styles.tipDate}>{fmtDate(data[idx].date, locale)}</Text>
              <Text style={styles.tipVal}>{fmtRate(data[idx].value, locale)}</Text>
            </View>
          )}

          {/* Animated scrub cursor — position comes from the shared value, not React state. */}
          <Animated.View pointerEvents="none" style={[styles.hair, { height: PAD_TOP + plotH, top: 0 }, lineStyle]} />
          <Animated.View pointerEvents="none" style={[styles.dotWrap, dotStyle]}>
            <View style={[styles.dotHalo, { backgroundColor: idx >= 0 ? colors.gold : color }]} />
            <View style={[styles.dot, { backgroundColor: idx >= 0 ? colors.gold : color }]} />
          </Animated.View>

          <GestureDetector gesture={gesture}>
            <View testID="chart-touch" style={[styles.overlay, { width: plotW }]} />
          </GestureDetector>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', direction: 'ltr' },
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  yLabel: { position: 'absolute', color: colors.textFaint, fontSize: 11, ...fonts.tabular },
  xLabel: { position: 'absolute', bottom: 2, color: colors.textFaint, fontSize: 11 },
  tip: {
    position: 'absolute',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(4,28,52,0.92)',
    borderWidth: 1,
    borderColor: colors.goldBorder,
    alignItems: 'center',
    zIndex: 3,
  },
  tipDate: { color: colors.textDim, fontSize: 11 },
  tipVal: { color: colors.goldSoft, fontSize: 15, fontWeight: '700', ...fonts.tabular },
  hair: {
    position: 'absolute',
    left: 0,
    width: 1.2,
    backgroundColor: colors.gold,
    opacity: 0.9,
    zIndex: 2,
  },
  dotWrap: { position: 'absolute', left: 0, top: 0, zIndex: 3, alignItems: 'center', justifyContent: 'center' },
  dotHalo: { position: 'absolute', width: 20, height: 20, borderRadius: 10, opacity: 0.3 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: colors.navy },
});
