import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { pairRate } from '../api/rates';
import CurrencyChip from '../components/CurrencyChip';
import CurrencyPicker from '../components/CurrencyPicker';
import GlassCard from '../components/GlassCard';
import PressableScale from '../components/PressableScale';
import { ErrorState, Skeleton } from '../components/States';
import Txt from '../components/Txt';
import { useApp, useAppStatus } from '../state/AppContext';
import { colors, fonts, radius } from '../theme';
import { NATIVE_DRIVER } from '../utils/anim';
import { POPULAR, currencyName, flagOf } from '../utils/currencies';
import { fmtAmount, fmtNumber, fmtRate } from '../utils/format';
import { tap } from '../utils/haptics';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];
const MAX_LEN = 12;

function applyKey(cur: string, k: string): string {
  if (k === 'C') return '0';
  if (k === '⌫') return cur.length <= 1 ? '0' : cur.slice(0, -1);
  if (k === '.') return cur.includes('.') ? cur : cur + '.';
  if (cur.replace('.', '').length >= MAX_LEN) return cur;
  const [, dec] = cur.split('.');
  if (dec != null && dec.length >= 4) return cur;
  return cur === '0' ? k : cur + k;
}

function ConvertScreen(_props: { active: boolean }) {
  const { t, rates, settings, locale, refresh, isRTL } = useApp();
  const { status } = useAppStatus();
  const endAlign = { textAlign: isRTL ? 'left' : 'right' } as const;
  const [amount, setAmount] = useState('100');
  const [from, setFrom] = useState(settings.featured);
  const [to, setTo] = useState(settings.base === settings.featured ? 'EUR' : settings.base);
  const [picker, setPicker] = useState<null | 'from' | 'to'>(null);
  const spin = useState(() => new Animated.Value(0))[0];
  const swapTurns = useRef(0);

  const value = parseFloat(amount) || 0;
  const rate = pairRate(rates?.latest, from, to);
  const result = rate != null ? value * rate : null;

  const press = (k: string) => setAmount((a) => applyKey(a, k));

  // Web: physical keyboard support.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === '.' || e.key === ',') press('.');
      else if (e.key === 'Backspace') press('⌫');
      else if (e.key === 'Escape' || e.key === 'Delete') press('C');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const swap = () => {
    swapTurns.current += 1;
    Animated.spring(spin, { toValue: swapTurns.current, friction: 6, tension: 80, useNativeDriver: NATIVE_DRIVER }).start();
    setFrom(to);
    setTo(from);
  };
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'], extrapolate: 'extend' });

  const decimalSep = fmtNumber(1.5, locale, 1, 1).charAt(1) || '.';
  const quick = useMemo(() => POPULAR.filter((c) => c !== from && rates?.latest[c] != null).slice(0, 8), [from, rates]);

  // Display: format integer part with locale, keep typed decimals.
  const [intPart, decPart] = amount.split('.');
  const shownAmount =
    fmtNumber(parseInt(intPart || '0', 10), locale, 0, 0) + (decPart !== undefined ? decimalSep + decPart : '');

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Txt style={styles.title}>💱 {t('tabConvert')}</Txt>

        {!rates && status === 'error' ? (
          <ErrorState onRetry={() => void refresh(true)} />
        ) : (
          <GlassCard gold style={{ padding: 16, gap: 10 }}>
            <View style={styles.sideRow}>
              <CurrencyChip code={from} label={t('from')} big onPress={() => setPicker('from')} testID="convert-from" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt faint align="end" style={{ fontSize: 12 }}>
                  {t('amount')}
                </Txt>
                <Text style={[styles.amount, endAlign]} numberOfLines={1} adjustsFontSizeToFit testID="convert-amount">
                  {shownAmount}
                </Text>
              </View>
            </View>

            <View style={styles.swapRow}>
              <View style={styles.divider} />
              <PressableScale onPress={swap} haptic="medium" accessibilityLabel={t('swap')} testID="convert-swap">
                <Animated.View style={[styles.swapBtn, { transform: [{ rotate }] }]}>
                  <Text style={styles.swapTxt}>⇅</Text>
                </Animated.View>
              </PressableScale>
              <View style={styles.divider} />
            </View>

            <View style={styles.sideRow}>
              <CurrencyChip code={to} label={t('to')} big onPress={() => setPicker('to')} testID="convert-to" />
              <View style={{ flex: 1, minWidth: 0 }}>
                {rates ? (
                  <Text style={[styles.amount, endAlign, { color: colors.gold }]} numberOfLines={1} adjustsFontSizeToFit testID="convert-result">
                    {result != null ? fmtAmount(result, locale) : '—'}
                  </Text>
                ) : (
                  <Skeleton width="70%" height={36} style={{ alignSelf: 'flex-end' }} />
                )}
              </View>
            </View>
            {rate != null && (
              <Txt dim align="center" style={{ fontSize: 13, marginTop: 4 }}>
                1 {from} = {fmtRate(rate, locale)} {to} · 1 {to} = {fmtRate(1 / rate, locale)} {from}
              </Txt>
            )}
          </GlassCard>
        )}

        <View style={styles.keypad}>
          {KEYS.map((k) => (
            <PressableScale
              key={k}
              onPress={() => press(k)}
              onLongPress={k === '⌫' ? () => press('C') : undefined}
              haptic="light"
              style={[styles.key, k === '⌫' && styles.keyAlt]}
              testID={`key-${k === '.' ? 'dot' : k === '⌫' ? 'back' : k}`}
            >
              <Text style={styles.keyTxt}>{k === '.' ? decimalSep : k}</Text>
            </PressableScale>
          ))}
        </View>
        <PressableScale onPress={() => press('C')} style={styles.clear} testID="key-clear">
          <Text style={{ color: colors.textDim, fontWeight: '700' }}>C</Text>
        </PressableScale>

        <Txt style={styles.section}>{t('quick')}</Txt>
        <View style={styles.grid}>
          {quick.map((c) => {
            const r = pairRate(rates?.latest, from, c);
            return (
              <PressableScale
                key={c}
                style={styles.cell}
                onPress={() => {
                  tap('select');
                  setTo(c);
                }}
                haptic={false}
                testID={`quick-${c}`}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 20 }}>{flagOf(c)}</Text>
                  <Text style={styles.cellCode}>{c}</Text>
                </View>
                <Text style={styles.cellVal} numberOfLines={1} adjustsFontSizeToFit>
                  {r != null ? fmtAmount(value * r, locale) : '—'}
                </Text>
                <Txt faint style={{ fontSize: 11 }} numberOfLines={1}>
                  {currencyName(c, locale)}
                </Txt>
              </PressableScale>
            );
          })}
        </View>
      </ScrollView>
      <CurrencyPicker
        visible={picker !== null}
        selected={picker === 'from' ? from : to}
        title={picker === 'from' ? t('from') : t('to')}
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

export default React.memo(ConvertScreen);

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  title: { fontSize: 26, fontWeight: '900', color: colors.gold },
  sideRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  amount: { color: colors.text, fontSize: 36, fontWeight: '800', textAlign: 'right', ...fonts.tabular, writingDirection: 'ltr' },
  swapRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { flex: 1, height: 1, backgroundColor: colors.border },
  swapBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.gold,
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 4,
  },
  swapTxt: { color: colors.navy, fontSize: 22, fontWeight: '900' },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, direction: 'ltr' },
  key: {
    width: '30%',
    flexGrow: 1,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyAlt: { backgroundColor: 'rgba(232,184,74,0.12)', borderColor: colors.goldBorder },
  keyTxt: { color: colors.text, fontSize: 24, fontWeight: '600' },
  clear: { alignSelf: 'center', paddingHorizontal: 28, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.card },
  section: { fontSize: 17, fontWeight: '800', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: {
    width: '47%',
    flexGrow: 1,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  cellCode: { color: colors.text, fontWeight: '800', fontSize: 14 },
  cellVal: { color: colors.goldSoft, fontWeight: '800', fontSize: 18, ...fonts.tabular },
});
