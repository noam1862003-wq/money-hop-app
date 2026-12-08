/**
 * PERF (2.1.0) + redesign: one virtualised FlatList (major-pair "today's rate" cards,
 * then the user's targets) instead of a ScrollView of heavy cards; the old per-card
 * push Animated.Values, forecast regression and suggestion picker are gone. Hoppy
 * runs the crazy flipbook loop and is paused while this tab is not focused.
 * Every card shows the CURRENT rate large, plus 1w / 1m / 1y ago and the 1-year low —
 * plain history from the cached rates, no buy/sell recommendation.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Arrow from '../components/Arrow';
import CurrencyPicker from '../components/CurrencyPicker';
import GlassCard from '../components/GlassCard';
import HoppyAdvisor from '../components/HoppyAdvisor';
import AlertTimePicker from '../components/AlertTimePicker';
import MapsButton from '../components/MapsButton';
import PressableScale from '../components/PressableScale';
import Txt from '../components/Txt';
import type { StringKey } from '../i18n';
import { useApp } from '../state/AppContext';
import { pairLabel, viewTarget, type Target, type TargetSide, type TargetView } from '../state/targets';
import { changeColor, colors, fonts, radius } from '../theme';
import { flagOf } from '../utils/currencies';
import { fmtDate, fmtPct, fmtRate, fmtSigned } from '../utils/format';
import { tap } from '../utils/haptics';
import { majorsFor, rateSnapshot, type PastRate } from '../utils/rateStats';

type Row =
  | { k: 'section'; id: string; title: string; sub?: string }
  | { k: 'major'; id: string; code: string }
  | { k: 'target'; id: string; view: TargetView }
  | { k: 'empty'; id: string };

type EditorState = null | { mode: 'add'; from?: string; to?: string } | { mode: 'edit'; id: string };

/* ----------------------------- cards ----------------------------- */

function PastCell({ label, p, mult, locale, none }: { label: string; p: PastRate | null; mult: number; locale: string; none: string }) {
  const col = changeColor(p?.changePct);
  return (
    <View style={styles.cell}>
      <Txt style={styles.cellLbl} numberOfLines={1}>
        {label}
      </Txt>
      <Text style={[styles.cellVal, fonts.tabular]} numberOfLines={1} adjustsFontSizeToFit>
        {p ? fmtRate(p.value * mult, locale) : '—'}
      </Text>
      {p ? (
        <View style={styles.cellChgRow}>
          <Arrow delta={p.changePct} size={9} />
          <Text style={[styles.cellChg, { color: col }, fonts.tabular]}>{fmtPct(p.changePct, locale)}</Text>
        </View>
      ) : (
        <Txt faint style={styles.cellChg}>
          {none}
        </Txt>
      )}
    </View>
  );
}

/** Big current rate + past rates grid. Shared by the major-pair cards and target cards. */
function RateCard({
  from,
  to,
  header,
  footer,
  gold,
}: {
  from: string;
  to: string;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  gold?: boolean;
}) {
  const { t, rates, locale } = useApp();
  const snap = useMemo(() => rateSnapshot(rates, from, to), [rates, from, to]);
  const mult = snap.current != null && snap.current < 0.1 ? 100 : 1;
  return (
    <GlassCard gold={gold} style={styles.card}>
      <View style={styles.cardTop}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.flags}>
            {flagOf(from)}  {flagOf(to)}
          </Text>
          <Txt style={styles.pair}>{pairLabel(from, to)}</Txt>
        </View>
        {header}
      </View>

      <Txt faint style={styles.todayLbl}>
        {t('currentRate')} · {mult} {from}
      </Txt>
      <View style={styles.bigRow}>
        <Text style={[styles.big, fonts.tabular]} adjustsFontSizeToFit numberOfLines={1} testID={`rate-${from}-${to}`}>
          {snap.current == null ? '—' : fmtRate(snap.current * mult, locale)}
        </Text>
        <Text style={styles.bigCode}>{to}</Text>
      </View>

      <View style={styles.grid}>
        <PastCell label={t('ago1w')} p={snap.week} mult={mult} locale={locale} none={t('noPastData')} />
        <PastCell label={t('ago1m')} p={snap.month} mult={mult} locale={locale} none={t('noPastData')} />
        <PastCell label={t('ago1y')} p={snap.year} mult={mult} locale={locale} none={t('noPastData')} />
        <View style={styles.cell}>
          <Txt style={styles.cellLbl} numberOfLines={1}>
            {t('yearLowLbl')}
          </Txt>
          <Text style={[styles.cellVal, fonts.tabular]} numberOfLines={1} adjustsFontSizeToFit>
            {snap.yearLow ? fmtRate(snap.yearLow.value * mult, locale) : '—'}
          </Text>
          {snap.yearLow ? (
            <Txt faint style={styles.cellChg}>
              {fmtDate(snap.yearLow.date, locale)}
            </Txt>
          ) : (
            <Txt faint style={styles.cellChg}>
              {t('noPastData')}
            </Txt>
          )}
        </View>
      </View>
      {footer}
    </GlassCard>
  );
}

const MajorCard = React.memo(function MajorCard({ code, onSetTarget }: { code: string; onSetTarget: (code: string) => void }) {
  const { t, settings } = useApp();
  return (
    <RateCard
      from={code}
      to={settings.base}
      header={
        <Pressable onPress={() => onSetTarget(code)} style={styles.ghostPill} accessibilityRole="button" testID={`set-target-${code}`}>
          <Txt style={styles.ghostPillTxt}>{t('setTargetShort')}</Txt>
        </Pressable>
      }
    />
  );
});

const TargetCard = React.memo(function TargetCard({
  view,
  onEdit,
  onDelete,
  onToggle,
  onConverted,
  onTap,
}: {
  view: TargetView;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string, on: boolean) => void;
  onConverted: (id: string) => void;
  onTap: (id: string) => void;
}) {
  const { t, locale } = useApp();
  const { target: tg, inZone, distance, missed } = view;
  return (
    <RateCard
      from={tg.from}
      to={tg.to}
      gold={inZone || missed}
      header={
        <Switch
          value={tg.enabled}
          onValueChange={(on) => onToggle(tg.id, on)}
          trackColor={{ true: colors.emerald, false: '#445' }}
          thumbColor={tg.enabled ? colors.gold : '#ccd'}
        />
      }
      footer={
        <>
          <Pressable onPress={() => onTap(tg.id)} accessibilityRole="button" style={styles.targetLine}>
            <Txt style={styles.targetTxt}>
              🎯 {tg.side === 'below' ? t('sideBelow') : t('sideAbove')} {fmtRate(tg.threshold, locale)}
            </Txt>
            {inZone ? (
              <View style={styles.reached}>
                <Txt style={styles.reachedTxt}>✓ {t('targetReached')}</Txt>
              </View>
            ) : distance != null ? (
              <Txt faint style={{ fontSize: 12 }}>
                {t('fromTarget', { distance: fmtSigned(distance, locale) })}
              </Txt>
            ) : null}
          </Pressable>
          {missed ? <Txt style={styles.missed}>{t('youMissedBody', { pair: pairLabel(tg.from, tg.to), target: fmtRate(tg.threshold, locale) })}</Txt> : null}
          <View style={styles.actions}>
            <PressableScale onPress={() => onConverted(tg.id)} style={styles.actionPrimary} testID={`converted-${tg.id}`}>
              <Text style={styles.actionPrimaryTxt}>{tg.convertedAt && !missed && !inZone ? t('convertedOk') : t('iConverted')}</Text>
            </PressableScale>
            <Pressable onPress={() => onEdit(tg.id)} style={styles.actionGhost} accessibilityRole="button">
              <Txt style={styles.ghostTxt}>{t('editTarget')}</Txt>
            </Pressable>
            <Pressable onPress={() => onDelete(tg.id)} style={styles.actionGhost} accessibilityRole="button">
              <Txt style={[styles.ghostTxt, { color: colors.down }]}>{t('deleteTarget')}</Txt>
            </Pressable>
          </View>
        </>
      }
    />
  );
});

/* ----------------------------- screen ----------------------------- */

function ObsessionScreen({ active }: { active: boolean }) {
  const { t, locale, rates, targets, addTarget, updateTarget, removeTarget, markConverted, settings } = useApp();
  const [editor, setEditor] = useState<EditorState>(null);
  // Only the tapped target id is kept in state. The line (words AND number formatting) is
  // rebuilt from live data with the current t()/locale on every render, so it can never
  // stay in the previous language after a switch.
  const [spokenId, setSpokenId] = useState<string | null>(null);
  const [lineKey, setLineKey] = useState(0);

  const views = useMemo(() => targets.map((tg) => viewTarget(tg, rates)), [targets, rates]);

  const line = useMemo(() => {
    const v = spokenId ? views.find((x) => x.target.id === spokenId) : null;
    if (!v || v.rate == null) return null;
    const key: StringKey = v.recommend === 'now' ? 'obsessedHit' : v.missed ? 'obsessedWatch' : 'obsessedWait';
    return t(key, {
      from: v.target.from,
      to: v.target.to,
      pair: pairLabel(v.target.from, v.target.to),
      rate: fmtRate(v.rate, locale),
      target: fmtRate(v.target.threshold, locale),
      distance: fmtSigned(Math.abs(v.distance ?? 0), locale),
    });
  }, [spokenId, views, t, locale]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [
      { k: 'section', id: 's-today', title: t('todayRates'), sub: t('todayRatesSub', { base: `${flagOf(settings.base)} ${settings.base}` }) },
      ...majorsFor(settings.base).map((code): Row => ({ k: 'major', id: `m-${code}`, code })),
      { k: 'section', id: 's-targets', title: t('yourTargets') },
    ];
    if (views.length === 0) out.push({ k: 'empty', id: 'empty' });
    else for (const v of views) out.push({ k: 'target', id: v.target.id, view: v });
    return out;
  }, [t, settings.base, views]);

  const sayFor = useCallback(
    (id: string) => {
      const v = views.find((x) => x.target.id === id);
      if (!v || v.rate == null) return;
      setSpokenId(id);
      setLineKey((n) => n + 1);
    },
    [views],
  );

  const onSetTarget = useCallback((code: string) => setEditor({ mode: 'add', from: code, to: settings.base }), [settings.base]);
  const onEdit = useCallback((id: string) => setEditor({ mode: 'edit', id }), []);
  const onDelete = useCallback(
    (id: string) => {
      tap('medium');
      void removeTarget(id);
    },
    [removeTarget],
  );
  const onToggle = useCallback((id: string, on: boolean) => void updateTarget(id, { enabled: on }), [updateTarget]);
  const onConverted = useCallback(
    (id: string) => {
      tap('success');
      void markConverted(id);
    },
    [markConverted],
  );

  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      switch (item.k) {
        case 'section':
          return (
            <View style={{ marginTop: 6 }}>
              <Txt style={styles.section}>{item.title}</Txt>
              {item.sub ? <Txt faint style={{ fontSize: 12.5 }}>{item.sub}</Txt> : null}
            </View>
          );
        case 'major':
          return <MajorCard code={item.code} onSetTarget={onSetTarget} />;
        case 'target':
          return <TargetCard view={item.view} onEdit={onEdit} onDelete={onDelete} onToggle={onToggle} onConverted={onConverted} onTap={sayFor} />;
        default:
          return (
            <GlassCard>
              <Txt style={styles.empty}>{t('noTargets')}</Txt>
            </GlassCard>
          );
      }
    },
    [onSetTarget, onEdit, onDelete, onToggle, onConverted, sayFor, t],
  );

  const header = (
    <View style={{ gap: 12 }}>
      <Txt style={styles.title}>{t('obsessionTitle')}</Txt>
      <Txt style={styles.lead}>{t('obsLead')}</Txt>
      <HoppyAdvisor size={150} persona="obsessed" active={active} line={line} lineKey={lineKey} />
      <MapsButton />
      <AlertTimePicker />
    </View>
  );

  const footer = (
    <View style={{ gap: 12, marginTop: 8 }}>
      <PressableScale
        onPress={() => {
          tap('select');
          setEditor({ mode: 'add' });
        }}
        style={styles.addBtn}
        testID="add-target"
      >
        <Text style={styles.addTxt}>＋  {t('addTarget')}</Text>
      </PressableScale>
      <Txt faint align="center" style={{ fontSize: 11 }}>
        {t('disclaimer')}
      </Txt>
    </View>
  );

  return (
    <View style={styles.root}>
      <FlatList
        data={rows}
        keyExtractor={rowKey}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        contentContainerStyle={styles.scroll}
        ItemSeparatorComponent={Gap}
        initialNumToRender={6}
        maxToRenderPerBatch={4}
        windowSize={7}
        showsVerticalScrollIndicator={false}
      />

      {editor && (
        <TargetEditor
          mode={editor.mode}
          existing={editor.mode === 'edit' ? targets.find((x) => x.id === editor.id) : undefined}
          presetFrom={editor.mode === 'add' ? editor.from : undefined}
          presetTo={editor.mode === 'add' ? editor.to : undefined}
          onClose={() => setEditor(null)}
          onSave={async (input) => {
            if (editor.mode === 'add') await addTarget(input);
            else await updateTarget(editor.id, input);
            setEditor(null);
          }}
        />
      )}
    </View>
  );
}

const rowKey = (r: Row) => r.id;
const Gap = () => <View style={{ height: 12 }} />;

export default React.memo(ObsessionScreen);

/* ----------------------------- editor ----------------------------- */

/** Simple numeric target: pair, direction, rate. No default rate, no suggestions, no forecast. */
function TargetEditor({
  mode,
  existing,
  presetFrom,
  presetTo,
  onClose,
  onSave,
}: {
  mode: 'add' | 'edit';
  existing?: Target;
  presetFrom?: string;
  presetTo?: string;
  onClose: () => void;
  onSave: (input: { from: string; to: string; threshold: number; side: TargetSide }) => void | Promise<void>;
}) {
  const { t, settings, rates, locale } = useApp();
  const [from, setFrom] = useState(existing?.from ?? presetFrom ?? settings.featured ?? 'USD');
  const [to, setTo] = useState(existing?.to ?? presetTo ?? settings.base ?? 'ILS');
  const [side, setSide] = useState<TargetSide>(existing?.side ?? 'below');
  const [raw, setRaw] = useState(existing ? String(existing.threshold) : '');
  const [pick, setPick] = useState<null | 'from' | 'to'>(null);

  const snap = useMemo(() => rateSnapshot(rates, from, to), [rates, from, to]);
  const threshold = Number(raw.replace(',', '.'));
  const valid = Number.isFinite(threshold) && threshold > 0 && from !== to;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <Txt style={styles.sheetTitle}>{mode === 'add' ? t('pickATarget') : t('editTarget')}</Txt>

        <View style={styles.pairRow}>
          <Pressable style={styles.curBtn} onPress={() => setPick('from')}>
            <Text style={styles.curFlag}>{flagOf(from)}</Text>
            <Txt style={styles.curCode}>{from}</Txt>
          </Pressable>
          <Txt style={styles.slash}>/</Txt>
          <Pressable style={styles.curBtn} onPress={() => setPick('to')}>
            <Text style={styles.curFlag}>{flagOf(to)}</Text>
            <Txt style={styles.curCode}>{to}</Txt>
          </Pressable>
        </View>

        {snap.current != null ? (
          <Txt dim style={styles.hint}>
            {t('currentRate')}: {fmtRate(snap.current, locale)}
          </Txt>
        ) : null}

        <View style={styles.sideRow}>
          {(['below', 'above'] as const).map((s) => (
            <Pressable key={s} onPress={() => setSide(s)} style={[styles.sideBtn, side === s && styles.sideBtnOn]}>
              <Txt style={[styles.sideTxt, side === s && styles.sideTxtOn]}>{s === 'below' ? t('sideBelow') : t('sideAbove')}</Txt>
            </Pressable>
          ))}
        </View>
        <Txt style={styles.hint}>{side === 'above' ? t('targetAbove') : t('targetBelow')}</Txt>

        <Txt style={styles.fieldLbl}>{t('targetRate')}</Txt>
        <TextInput
          value={raw}
          onChangeText={setRaw}
          keyboardType="decimal-pad"
          placeholder={t('targetRate')}
          placeholderTextColor={colors.textFaint}
          style={styles.input}
          testID="target-rate-input"
          autoFocus={mode === 'add'}
        />

        <View style={styles.sheetActions}>
          <Pressable onPress={onClose} style={styles.actionGhost}>
            <Txt style={styles.ghostTxt}>{t('cancel')}</Txt>
          </Pressable>
          <PressableScale
            onPress={() => valid && onSave({ from, to, threshold, side })}
            style={[styles.actionPrimary, !valid && { opacity: 0.4 }]}
            disabled={!valid}
            testID="save-target"
          >
            <Text style={styles.actionPrimaryTxt}>{t('saveTarget')}</Text>
          </PressableScale>
        </View>
      </View>

      <CurrencyPicker
        visible={pick != null}
        title={t('chooseCurrency')}
        selected={pick === 'from' ? from : to}
        onSelect={(code) => {
          if (pick === 'from') setFrom(code);
          else if (pick === 'to') setTo(code);
          setPick(null);
        }}
        onClose={() => setPick(null)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 },
  title: { fontSize: 26, fontWeight: '900', color: colors.gold },
  lead: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  empty: { color: colors.textDim, lineHeight: 20 },
  card: { padding: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  flags: { fontSize: 20 },
  pair: { fontSize: 17, fontWeight: '800', color: colors.text, marginTop: 1 },
  todayLbl: { fontSize: 12, marginTop: 10 },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, direction: 'ltr' },
  big: { color: colors.text, fontSize: 46, fontWeight: '800', letterSpacing: -1, flexShrink: 1 },
  bigCode: { color: colors.gold, fontSize: 20, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  cell: {
    width: '48%',
    flexGrow: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  cellLbl: { color: colors.textFaint, fontSize: 11.5 },
  cellVal: { color: colors.text, fontSize: 18, fontWeight: '800' },
  cellChgRow: { flexDirection: 'row', alignItems: 'center', gap: 4, direction: 'ltr' },
  cellChg: { fontSize: 12, fontWeight: '700' },
  ghostPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    backgroundColor: 'rgba(232,184,74,0.10)',
  },
  ghostPillTxt: { color: colors.gold, fontWeight: '800', fontSize: 12.5 },
  targetLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  targetTxt: { color: colors.text, fontWeight: '700', fontSize: 15 },
  reached: { backgroundColor: 'rgba(43,212,125,0.16)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  reachedTxt: { color: colors.up, fontWeight: '800', fontSize: 12.5 },
  missed: { color: colors.goldSoft, marginTop: 10, lineHeight: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 },
  actionPrimary: { backgroundColor: colors.gold, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  actionPrimaryTxt: { color: colors.navy, fontWeight: '800' },
  actionGhost: { paddingHorizontal: 8, paddingVertical: 8 },
  ghostTxt: { color: colors.textDim, fontWeight: '700' },
  addBtn: {
    alignSelf: 'center',
    backgroundColor: 'rgba(232,184,74,0.16)',
    borderColor: colors.goldBorder,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  addTxt: { color: colors.gold, fontWeight: '800', fontSize: 16 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.navy2,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
    borderColor: colors.goldBorder,
    borderWidth: 1,
    maxHeight: '92%',
  },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 16 },
  pairRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  curBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  curFlag: { fontSize: 22 },
  curCode: { fontSize: 18, fontWeight: '800' },
  slash: { fontSize: 22, color: colors.textDim },
  sideRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  sideBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  sideBtnOn: { borderColor: colors.gold, backgroundColor: 'rgba(232,184,74,0.16)' },
  sideTxt: { color: colors.textDim, fontWeight: '700' },
  sideTxtOn: { color: colors.gold },
  hint: { color: colors.textFaint, marginTop: 8, marginBottom: 4, fontSize: 13, lineHeight: 18 },
  fieldLbl: { color: colors.textDim, marginTop: 10, marginBottom: 6, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  sheetActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 16 },
});
