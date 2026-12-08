/**
 * PERF (2.1.0): the currency list is a virtualised FlatList (was ~35 rows rendered
 * inline in a ScrollView), rows are React.memo'd and take plain props (no context
 * subscription per row), the mascot is paused when this tab isn't focused, and
 * refresh state comes from the separate status context so toggling it doesn't
 * re-render the whole tree.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Platform, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { dailyChange, pairSeries, type RatesData } from '../api/rates';
import BrandLogo from '../components/BrandLogo';
import Arrow from '../components/Arrow';
import CurrencyChip from '../components/CurrencyChip';
import CurrencyPicker from '../components/CurrencyPicker';
import GlassCard from '../components/GlassCard';
import HoppyAdvisor from '../components/HoppyAdvisor';
import MapsButton from '../components/MapsButton';
import PressableScale from '../components/PressableScale';
import Sparkline from '../components/Sparkline';
import { ErrorState, Skeleton, SkeletonList } from '../components/States';
import Txt from '../components/Txt';
import { useApp, useAppStatus } from '../state/AppContext';
import { changeColor, colors, fonts, radius } from '../theme';
import { CURRENCIES, currencyName, flagOf } from '../utils/currencies';
import { fmtDate, fmtDateTime, fmtPct, fmtRate, fmtSigned } from '../utils/format';


function Hero({ rates, onPickFeatured, onPickBase }: { rates: RatesData; onPickFeatured: () => void; onPickBase: () => void }) {
  const { settings, locale, t, update } = useApp();
  const { featured, base } = settings;
  const ch = dailyChange(rates, featured, base);
  const series = useMemo(() => pairSeries(rates.history, featured, base, 31).map((p) => p.value), [rates, featured, base]);
  const col = changeColor(ch?.abs);

  return (
    <GlassCard gold gradient={['rgba(11,110,79,0.55)', 'rgba(6,33,59,0.65)', 'rgba(4,28,52,0.8)']} style={styles.hero}>
      <View style={styles.heroTop}>
        <CurrencyChip code={featured} onPress={onPickFeatured} testID="featured-chip" />
        <PressableScale
          onPress={() => update({ featured: base, base: featured })}
          style={styles.swapMini}
          accessibilityLabel={t('swap')}
          testID="hero-swap"
          haptic="medium"
        >
          <Text style={{ color: colors.gold, fontSize: 16 }}>⇄</Text>
        </PressableScale>
        <CurrencyChip code={base} onPress={onPickBase} testID="base-chip" />
      </View>

      <Txt dim style={styles.heroLabel}>
        1 {featured} {flagOf(featured)} =
      </Txt>
      <View style={styles.bigRow}>
        <Text style={styles.big} adjustsFontSizeToFit numberOfLines={1} testID="hero-rate">
          {ch ? fmtRate(ch.value, locale) : '—'}
        </Text>
        <Text style={styles.bigCode}>{base}</Text>
      </View>

      <View style={styles.changeRow}>
        <View style={[styles.changePill, { backgroundColor: col + '22', borderColor: col + '55' }]}>
          <Arrow delta={ch?.abs} />
          <Text style={[styles.changeTxt, { color: col }]}>
            {ch?.abs != null ? `${fmtSigned(ch.abs, locale)}  (${fmtPct(ch.pct ?? 0, locale)})` : '—'}
          </Text>
        </View>
        <Txt faint style={{ fontSize: 12 }}>
          {t('today')}
        </Txt>
      </View>

      {series.length > 1 && (
        <View style={{ marginTop: 14 }}>
          <Sparkline values={series} color={changeColor(series[series.length - 1] - series[0])} height={64} />
          <Txt faint style={{ fontSize: 11, marginTop: 4 }}>
            {t('last30')} · {t('ratesOf', { date: fmtDate(rates.latestDate, locale) })}
          </Txt>
        </View>
      )}
    </GlassCard>
  );
}

const CurrencyRow = React.memo(function CurrencyRow({
  code,
  rates,
  base,
  locale,
  isFeatured,
  onPick,
}: {
  code: string;
  rates: RatesData;
  base: string;
  locale: string;
  isFeatured: boolean;
  onPick: (code: string) => void;
}) {
  const ch = dailyChange(rates, code, base);
  if (!ch) return null;
  const mult = ch.value < 0.1 ? 100 : 1;
  const col = changeColor(ch.abs);
  return (
    <PressableScale
      onPress={() => onPick(code)}
      haptic="select"
      scaleTo={0.98}
      style={[styles.row, isFeatured && styles.rowFeatured]}
      testID={`row-${code}`}
    >
      <Text style={styles.rowFlag}>{flagOf(code)}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt style={styles.rowCode}>
          {mult > 1 ? `${mult} ` : ''}
          {code} {isFeatured ? '⭐' : ''}
        </Txt>
        <Txt dim style={styles.rowName} numberOfLines={1}>
          {currencyName(code, locale)}
        </Txt>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.rowVal}>
          {fmtRate(ch.value * mult, locale)} <Text style={styles.rowBase}>{base}</Text>
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Arrow delta={ch.abs} size={10} />
          <Text style={[styles.rowPct, { color: col }]}>{ch.pct != null ? fmtPct(ch.pct, locale) : '—'}</Text>
        </View>
      </View>
    </PressableScale>
  );
});

function HomeScreen({ active }: { active: boolean }) {
  const { t, rates, refresh, settings, update, locale } = useApp();
  const { status, offline, refreshing } = useAppStatus();
  const [picker, setPicker] = useState<null | 'featured' | 'base'>(null);

  const list = useMemo(
    () => (rates ? CURRENCIES.map((c) => c.code).filter((c) => c !== settings.base && rates.latest[c] != null) : []),
    [rates, settings.base],
  );

  const pickFeatured = useCallback((code: string) => update({ featured: code }), [update]);
  const onRefresh = useCallback(() => void refresh(true), [refresh]);
  const openFeatured = useCallback(() => setPicker('featured'), []);
  const openBase = useCallback(() => setPicker('base'), []);

  const renderItem = useCallback(
    ({ item }: { item: string }) =>
      rates ? (
        <CurrencyRow code={item} rates={rates} base={settings.base} locale={locale} isFeatured={item === settings.featured} onPick={pickFeatured} />
      ) : null,
    [rates, settings.base, settings.featured, locale, pickFeatured],
  );

  const header = (
    <View style={{ gap: 14 }}>
      <View style={styles.header}>
        <BrandLogo subtitle={`${t('tagline')}  💵🌍`} />
        {Platform.OS === 'web' && (
          <PressableScale onPress={onRefresh} style={styles.refreshBtn} accessibilityLabel={t('refresh')} testID="refresh">
            <Text style={{ color: colors.gold, fontSize: 18 }}>{refreshing ? '…' : '↻'}</Text>
          </PressableScale>
        )}
      </View>

      <View style={styles.hoppyWrap}>
        <HoppyAdvisor size={150} active={active} autoWalkIn />
      </View>

      {rates ? (
        <Hero rates={rates} onPickFeatured={openFeatured} onPickBase={openBase} />
      ) : status === 'error' ? (
        <ErrorState onRetry={onRefresh} />
      ) : (
        <GlassCard style={[styles.hero, { gap: 14 }]}>
          <Skeleton width="55%" height={20} />
          <Skeleton width="80%" height={48} />
          <Skeleton width="40%" height={18} />
          <Skeleton height={60} />
        </GlassCard>
      )}

      {rates && (
        <View style={styles.metaRow}>
          {offline ? (
            <View style={styles.offline}>
              <Text style={{ color: colors.goldSoft, fontSize: 12 }}>📴 {t('offline')}</Text>
            </View>
          ) : null}
          <Txt faint style={{ fontSize: 12, flex: 1 }}>
            🕒 {t('lastUpdated', { date: fmtDateTime(rates.fetchedAt, locale) })}
          </Txt>
        </View>
      )}

      <MapsButton />

      {(rates || status !== 'error') && (
        <Txt style={styles.section}>{t('allIn', { base: `${flagOf(settings.base)} ${settings.base}` })}</Txt>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={list}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={!rates && status !== 'error' ? <SkeletonList /> : undefined}
        ListFooterComponent={
          <Txt faint align="center" style={{ fontSize: 11, marginTop: 14 }}>
            {t('disclaimer')}
          </Txt>
        }
        contentContainerStyle={styles.content}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={<RefreshControl refreshing={refreshing && !!rates} onRefresh={onRefresh} tintColor={colors.gold} colors={[colors.gold]} />}
      />

      <CurrencyPicker
        visible={picker !== null}
        title={picker === 'base' ? t('homeCurrency') : t('featured')}
        selected={picker === 'base' ? settings.base : settings.featured}
        onClose={() => setPicker(null)}
        onSelect={(code) => {
          if (picker === 'base') update(code === settings.featured ? { base: code, featured: settings.base } : { base: code });
          else update(code === settings.base ? { featured: code, base: settings.featured } : { featured: code });
        }}
      />
    </View>
  );
}

const keyOf = (c: string) => c;

export default React.memo(HomeScreen);

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32 },
  header: { position: 'relative', alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  refreshBtn: {
    position: 'absolute',
    end: 0,
    top: 4,
    zIndex: 2,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hero: { padding: 18, borderRadius: radius.xl },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  swapMini: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(232,184,74,0.08)',
  },
  heroLabel: { fontSize: 15 },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, direction: 'ltr' },
  big: { color: colors.text, fontSize: 52, fontWeight: '800', letterSpacing: -1, flexShrink: 1, ...fonts.tabular },
  bigCode: { color: colors.gold, fontSize: 22, fontWeight: '800' },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  changePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, borderWidth: 1, direction: 'ltr' },
  changeTxt: { fontSize: 14, fontWeight: '700', ...fonts.tabular },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: -4 },
  offline: { backgroundColor: 'rgba(232,184,74,0.12)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  section: { fontSize: 17, fontWeight: '800', marginTop: 6, marginBottom: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    marginTop: 6,
    backgroundColor: 'rgba(8,30,52,0.55)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowFeatured: { backgroundColor: 'rgba(232,184,74,0.12)', borderColor: colors.goldBorder },
  rowFlag: { fontSize: 28 },
  rowCode: { fontSize: 15.5, fontWeight: '800' },
  rowName: { fontSize: 12.5 },
  rowVal: { color: colors.text, fontSize: 16, fontWeight: '700', ...fonts.tabular },
  rowBase: { color: colors.textFaint, fontSize: 11, fontWeight: '600' },
  rowPct: { fontSize: 12, fontWeight: '700', ...fonts.tabular },
  hoppyWrap: { width: '100%', marginTop: 2 },
});
