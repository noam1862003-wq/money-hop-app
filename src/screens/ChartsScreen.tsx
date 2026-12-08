import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { pairSeries, type Point } from '../api/rates';
import Arrow from '../components/Arrow';
import CurrencyChip from '../components/CurrencyChip';
import CurrencyPicker from '../components/CurrencyPicker';
import GlassCard from '../components/GlassCard';
import LineChart from '../components/LineChart';
import PressableScale from '../components/PressableScale';
import { ErrorState, Skeleton } from '../components/States';
import Txt from '../components/Txt';
import type { StringKey } from '../i18n';
import { useApp, useAppStatus } from '../state/AppContext';
import { changeColor, colors, fonts, radius } from '../theme';
import { fmtDate, fmtPct, fmtRate, fmtSigned } from '../utils/format';

type Range = { key: StringKey; days: number };
const RANGES: Range[] = [
  { key: 'r1w', days: 7 },
  { key: 'r1m', days: 31 },
  { key: 'r90d', days: 90 },
  { key: 'r6m', days: 183 },
  { key: 'r1y', days: 366 },
];

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Txt faint style={{ fontSize: 11.5 }}>
        {label}
      </Txt>
      <Txt style={[styles.statVal, color ? { color } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
    </View>
  );
}

function ChartsScreen(_props: { active: boolean }) {
  const { t, rates, settings, locale, refresh } = useApp();
  const { status } = useAppStatus();
  const [from, setFrom] = useState(settings.featured);
  const [to, setTo] = useState(settings.base === settings.featured ? 'EUR' : settings.base);
  const [range, setRange] = useState<Range>(RANGES[1]);
  const [picker, setPicker] = useState<null | 'from' | 'to'>(null);
  const [scrub, setScrub] = useState<Point | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const data = useMemo(() => (rates ? pairSeries(rates.history, from, to, range.days) : []), [rates, from, to, range]);

  const stats = useMemo(() => {
    if (data.length < 2) return null;
    const vals = data.map((p) => p.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const first = vals[0];
    const last = vals[vals.length - 1];
    return { min, max, avg, abs: last - first, pct: ((last - first) / first) * 100, last };
  }, [data]);

  const color = stats ? (stats.abs >= 0 ? colors.up : colors.down) : colors.flat;
  const shown = scrub ?? (data.length ? data[data.length - 1] : null);

  // LineChart clears the scrub itself whenever seriesKey changes.
  const seriesKey = `${from}|${to}|${range.days}`;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content}>
        <Txt style={styles.title}>📈 {t('tabCharts')}</Txt>

        <View style={styles.pairRow}>
          <CurrencyChip code={from} onPress={() => setPicker('from')} testID="chart-from" />
          <PressableScale
            onPress={() => {
              setFrom(to);
              setTo(from);
            }}
            haptic="medium"
            style={styles.swap}
            accessibilityLabel={t('swap')}
            testID="chart-swap"
          >
            <Text style={{ color: colors.gold, fontSize: 16 }}>⇄</Text>
          </PressableScale>
          <CurrencyChip code={to} onPress={() => setPicker('to')} testID="chart-to" />
        </View>

        <View style={styles.chips}>
          {RANGES.map((r) => {
            const active = r.key === range.key;
            return (
              <PressableScale
                key={r.key}
                onPress={() => {
                  setRange(r);
                }}
                haptic="select"
                style={[styles.chip, active && styles.chipActive]}
                testID={`range-${r.key}`}
              >
                <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{t(r.key)}</Text>
              </PressableScale>
            );
          })}
        </View>

        {!rates && status === 'error' ? (
          <ErrorState onRetry={() => void refresh(true)} />
        ) : (
          <GlassCard gold style={{ padding: 14 }}>
            {!rates ? (
              <View style={{ gap: 12 }}>
                <Skeleton width="50%" height={30} />
                <Skeleton height={220} />
              </View>
            ) : data.length < 2 ? (
              <Txt dim align="center" style={{ paddingVertical: 60 }}>
                {t('noHistory')}
              </Txt>
            ) : (
              <>
                <View style={styles.readout}>
                  <View style={{ flex: 1 }}>
                    <Txt faint style={{ fontSize: 12 }}>
                      1 {from} → {to} · {shown ? fmtDate(shown.date, locale) : ''}
                    </Txt>
                    <Txt style={styles.readVal} testID="chart-value">
                      {shown ? fmtRate(shown.value, locale) : '—'}
                    </Txt>
                  </View>
                  {stats && (
                    <View style={[styles.pctPill, { borderColor: color + '66', backgroundColor: color + '1f' }]}>
                      <Arrow delta={stats.abs} size={11} />
                      <Text style={{ color, fontWeight: '800', ...fonts.tabular }}>{fmtPct(stats.pct, locale)}</Text>
                    </View>
                  )}
                </View>
                {scrub && (
                  <PressableScale
                    onPress={() => {
                    setScrub(null);
                    setResetKey((n) => n + 1);
                  }}
                    style={styles.latestBtn}
                    testID="chart-latest"
                    haptic="select"
                  >
                    <Text style={styles.latestTxt}>{t('chartLatest')}</Text>
                  </PressableScale>
                )}
                <LineChart data={data} color={color} locale={locale} height={240} seriesKey={seriesKey} resetKey={resetKey} onScrub={setScrub} />
                <Txt faint align="center" style={{ fontSize: 11, marginTop: 6 }}>
                  {t('chartHint')}
                </Txt>
              </>
            )}
          </GlassCard>
        )}

        {stats && (
          <View style={styles.stats}>
            <Stat label={`${t('min')} ⬇`} value={fmtRate(stats.min, locale)} />
            <Stat label={`${t('max')} ⬆`} value={fmtRate(stats.max, locale)} />
            <Stat label={t('avg')} value={fmtRate(stats.avg, locale)} />
            <Stat label={t('change')} value={fmtSigned(stats.abs, locale)} color={changeColor(stats.abs)} />
          </View>
        )}
        <Txt faint align="center" style={{ fontSize: 11 }}>
          {t('disclaimer')}
        </Txt>
      </ScrollView>
      <CurrencyPicker
        visible={picker !== null}
        selected={picker === 'from' ? from : to}
        title={t('pair')}
        onClose={() => setPicker(null)}
        onSelect={(c) => {
          if (picker === 'from') {
            if (c === to) setTo(from);
            setFrom(c);
          } else {
            if (c === from) setFrom(to);
            setTo(c);
          }
        }}
      />
    </View>
  );
}

export default React.memo(ChartsScreen);

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  title: { fontSize: 26, fontWeight: '900', color: colors.gold },
  mascotRow: { flexDirection: 'row', alignItems: 'center' },
  pairRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  swap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', gap: 8, backgroundColor: colors.card, padding: 4, borderRadius: radius.pill },
  chip: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center' },
  chipActive: { backgroundColor: colors.gold },
  chipTxt: { color: colors.textDim, fontWeight: '700', fontSize: 13 },
  chipTxtActive: { color: colors.navy },
  readout: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  readVal: { fontSize: 30, fontWeight: '800', ...fonts.tabular },
  pctPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    width: '47%',
    flexGrow: 1,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  statVal: { fontSize: 18, fontWeight: '800', ...fonts.tabular },
  latestBtn: {
    marginStart: 10,
    backgroundColor: 'rgba(232,184,74,0.16)',
    borderColor: colors.goldBorder,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  latestTxt: { color: colors.gold, fontWeight: '800', fontSize: 13 },
});
