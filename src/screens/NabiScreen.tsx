/**
 * "Advice with Nabi" — text chat with Nabi, a personal currency buddy.
 *
 * Demo mode (default, no keys): answers are computed on-device from the live /
 * cached rates already in the app (src/nabi/engine.ts). If an endpoint is
 * configured (src/nabi/remote.ts) the question goes to the proxy in /backend and
 * we fall back to the demo engine when it can't be reached.
 *
 * PERF: FlatList thread, memoised bubbles, no timers except ONE short "typing"
 * delay per question; nothing animates continuously.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import GlassCard from '../components/GlassCard';
import Mascot from '../components/Mascot';
import PressableScale from '../components/PressableScale';
import Txt from '../components/Txt';
import { answer, resolvePair, type NabiContext, type NabiPair } from '../nabi/engine';
import { APP_VERSION, askNabiRemote, getNabiEndpoint, type ChatTurn, type NabiSource } from '../nabi/remote';
import { useApp } from '../state/AppContext';
import { colors, radius } from '../theme';
import { currencyName } from '../utils/currencies';
import { tap } from '../utils/haptics';
import { rateSnapshot, type RateSnapshot } from '../utils/rateStats';

type Msg =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'nabi'; text?: string; hello?: boolean; fallback?: boolean; sources?: NabiSource[] };

let nextId = 0;
const newId = () => `m${++nextId}`;
const HELLO: Msg = { id: 'hello', role: 'nabi', hello: true };

const Bubble = React.memo(function Bubble({ msg, helloText, fallbackText, opinionOnly, name }: { msg: Msg; helloText: string; fallbackText: string; opinionOnly: string; name: string }) {
  if (msg.role === 'user') {
    return (
      <View style={[styles.bubble, styles.userBubble]}>
        <Txt style={styles.userTxt}>{msg.text}</Txt>
      </View>
    );
  }
  const text = msg.hello ? helloText : (msg.text ?? '');
  return (
    <View style={[styles.bubble, styles.nabiBubble]}>
      <Txt style={styles.nabiName}>🦉 {name}</Txt>
      <Txt style={styles.nabiTxt}>{text}</Txt>
      {msg.fallback ? (
        <Txt faint style={styles.note}>
          {fallbackText}
        </Txt>
      ) : null}
      {msg.sources?.length ? (
        <View style={{ gap: 2, marginTop: 6 }}>
          {msg.sources.map((s) => (
            <Pressable key={s.url} onPress={() => void Linking.openURL(s.url).catch(() => {})} accessibilityRole="link">
              <Text style={styles.source} numberOfLines={1}>
                🔗 {s.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {/* Persistent on every Nabi message: opinion only, not licensed advice. */}
      <Txt faint style={styles.opinion}>
        {opinionOnly}
      </Txt>
    </View>
  );
});

function NabiScreen({ active }: { active: boolean }) {
  const { t, rates, settings, locale, isRTL, lang } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([HELLO]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const lastPair = useRef<NabiPair | null>(null);
  const alive = useRef(true);
  // Bumped on language switch / new chat so a reply still in flight is dropped, not shown in the old language.
  const epoch = useRef(0);
  const listRef = useRef<FlatList<Msg>>(null);
  const endpoint = useMemo(() => getNabiEndpoint(), []);

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  // Language switch: drop any messages already rendered in the previous language
  // (welcome is a flag and would re-translate, but demo replies are frozen strings).
  const langCode = lang.code;
  const langBoot = React.useRef(langCode);
  useEffect(() => {
    if (langBoot.current === langCode) return;
    langBoot.current = langCode;
    epoch.current += 1;
    lastPair.current = null;
    setMsgs([HELLO]);
    setInput('');
    setBusy(false);
  }, [langCode]);

  const ctxFor = useCallback(
    (): NabiContext => ({
      rates,
      base: settings.base,
      featured: settings.featured,
      locale,
      t,
      nameOf: (c) => currencyName(c, locale),
      lastPair: lastPair.current,
    }),
    [rates, settings.base, settings.featured, locale, t],
  );

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim().slice(0, 500);
      if (!text || busy) return;
      tap('light');
      setInput('');
      setBusy(true);
      const userMsg: Msg = { id: newId(), role: 'user', text };
      setMsgs((m) => [...m, userMsg]);
      const ctx = ctxFor();
      const myEpoch = epoch.current;

      let reply: string | null = null;
      let sources: NabiSource[] | undefined;
      let fallback = false;

      if (endpoint) {
        try {
          const history: ChatTurn[] = [...msgs, userMsg]
            .filter((m): m is Extract<Msg, { text?: string }> => !('hello' in m && m.hello) && !!m.text)
            .slice(-12)
            .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text as string }));
          const pair = resolvePair(text, ctx) ?? ctx.lastPair ?? { from: settings.featured, to: settings.base };
          const pairs: NabiPair[] = [pair, { from: 'USD', to: settings.base }, { from: 'EUR', to: settings.base }];
          const seen = new Set<string>();
          const snapshots: RateSnapshot[] = [];
          for (const p of pairs) {
            const k = `${p.from}>${p.to}`;
            if (seen.has(k) || p.from === p.to) continue;
            seen.add(k);
            snapshots.push(rateSnapshot(rates, p.from, p.to));
          }
          const r = await askNabiRemote(endpoint, {
            messages: history,
            lang: lang.code,
            locale,
            base: settings.base,
            featured: settings.featured,
            snapshots,
            client: { app: 'money-hop', version: APP_VERSION },
          });
          reply = r.reply;
          sources = r.sources;
          lastPair.current = pair;
        } catch {
          fallback = true; // unreachable / bad reply: answer from the in-app rates instead
        }
      }

      if (reply == null) {
        // A short "typing" beat so it feels like a conversation (one timer, not a loop).
        await new Promise((res) => setTimeout(res, 350 + Math.random() * 350));
        const a = answer(text, ctx);
        reply = a.text;
        if (a.pair) lastPair.current = a.pair;
      }

      if (!alive.current || myEpoch !== epoch.current) return;
      setMsgs((m) => [...m, { id: newId(), role: 'nabi', text: reply as string, fallback, sources }]);
      setBusy(false);
    },
    [busy, ctxFor, endpoint, msgs, rates, settings.base, settings.featured, lang.code, locale],
  );

  const newChat = useCallback(() => {
    tap('select');
    epoch.current += 1;
    lastPair.current = null;
    setMsgs([HELLO]);
    setBusy(false);
  }, []);

  useEffect(() => {
    if (active) listRef.current?.scrollToEnd({ animated: true });
  }, [msgs.length, busy, active]);

  const chips = useMemo(
    () => [t('nabiChipUsd'), t('nabiChipPeak'), t('nabiChipEur'), t('nabiChipWhen')],
    [t],
  );

  const helloText = t('nabiHello');
  const fallbackText = t('nabiFallback');
  const opinionOnly = t('nabiOpinionOnly');
  const nabiName = t('tabNabi');
  const renderItem = useCallback(
    ({ item }: { item: Msg }) => <Bubble msg={item} helloText={helloText} fallbackText={fallbackText} opinionOnly={opinionOnly} name={nabiName} />,
    [helloText, fallbackText, opinionOnly, nabiName],
  );

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={{ fontSize: 24 }}>🦉</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt style={styles.title} numberOfLines={1}>
            {t('nabiTitle')}
          </Txt>
          <Txt dim style={{ fontSize: 12.5 }} numberOfLines={1}>
            {t('nabiSubtitle')} · {endpoint ? t('nabiLiveBadge') : t('nabiDemoBadge')}
          </Txt>
        </View>
        <Mascot size={44} mode={busy ? 'think' : 'idle'} active={active} accessibilityLabel="Hoppy" />
        <Pressable onPress={newChat} hitSlop={8} style={styles.newChat} accessibilityRole="button" testID="nabi-new-chat">
          <Txt style={styles.newChatTxt}>{t('nabiNewChat')}</Txt>
        </Pressable>
      </View>

      {/* Pinned, always-visible disclaimer */}
      <View style={styles.pinned} accessibilityRole="alert" testID="nabi-disclaimer">
        <Text style={styles.pinnedIcon}>⚠️</Text>
        <Txt style={styles.pinnedTxt}>{t('nabiDisclaimer')}</Txt>
      </View>

      <FlatList
        ref={listRef}
        data={msgs}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ListHeaderComponent={
          <GlassCard gold style={styles.startCard}>
            <Txt style={styles.startTitle}>{t('nabiOpinionOnly')}</Txt>
            <Txt style={styles.startBody}>{t('nabiDisclaimer')}</Txt>
          </GlassCard>
        }
        ListFooterComponent={
          busy ? (
            <View style={[styles.bubble, styles.nabiBubble, { alignSelf: 'flex-start' }]}>
              <Txt dim style={{ fontSize: 14 }}>
                {t('nabiTyping')}
              </Txt>
            </View>
          ) : undefined
        }
        contentContainerStyle={styles.thread}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={9}
        onContentSizeChange={() => active && listRef.current?.scrollToEnd({ animated: true })}
      />

      {/* Suggestions */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipBar}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled"
      >
        {chips.map((c) => (
          <PressableScale key={c} onPress={() => void send(c)} haptic={false} style={styles.chip} disabled={busy}>
            <Txt style={styles.chipTxt} numberOfLines={1}>
              {c}
            </Txt>
          </PressableScale>
        ))}
      </ScrollView>

      {/* Composer */}
      <View style={styles.composer}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={t('nabiPlaceholder')}
          placeholderTextColor={colors.textFaint}
          style={[styles.input, { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' }]}
          returnKeyType="send"
          onSubmitEditing={() => void send(input)}
          blurOnSubmit={false}
          maxLength={500}
          testID="nabi-input"
        />
        <PressableScale
          onPress={() => void send(input)}
          style={[styles.send, (!input.trim() || busy) && { opacity: 0.45 }]}
          disabled={!input.trim() || busy}
          accessibilityLabel={t('nabiSend')}
          testID="nabi-send"
        >
          <Text style={styles.sendTxt}>{isRTL ? '◀' : '▶'}</Text>
        </PressableScale>
      </View>
      <Txt faint align="center" style={styles.footerNote} numberOfLines={2}>
        {t('nabiDisclaimer')}
      </Txt>
    </KeyboardAvoidingView>
  );
}

const keyOf = (m: Msg) => m.id;

export default React.memo(NabiScreen);

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(232,184,74,0.18)',
    borderWidth: 1,
    borderColor: colors.goldBorder,
  },
  title: { fontSize: 22, fontWeight: '900', color: colors.gold },
  newChat: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  newChatTxt: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: 'rgba(232,184,74,0.14)',
    borderWidth: 1,
    borderColor: colors.goldBorder,
  },
  pinnedIcon: { fontSize: 16 },
  pinnedTxt: { flex: 1, color: colors.goldSoft, fontSize: 12.5, fontWeight: '700', lineHeight: 17 },
  thread: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 10 },
  startCard: { padding: 14, gap: 6 },
  startTitle: { color: colors.gold, fontWeight: '900', fontSize: 15 },
  startBody: { color: colors.text, fontSize: 14, lineHeight: 20 },
  bubble: { maxWidth: '88%', borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 14 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: colors.gold },
  userTxt: { color: colors.navy, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  nabiBubble: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.09)', borderWidth: 1, borderColor: colors.border },
  nabiName: { color: colors.gold, fontWeight: '800', fontSize: 12, marginBottom: 3 },
  nabiTxt: { color: colors.text, fontSize: 15, lineHeight: 22 },
  note: { fontSize: 11.5, marginTop: 6 },
  source: { color: colors.goldSoft, fontSize: 12.5 },
  opinion: { fontSize: 10.5, marginTop: 8 },
  chipBar: { flexGrow: 0, flexShrink: 0, maxHeight: 52 },
  chips: { paddingHorizontal: 16, paddingVertical: 8, gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: 'rgba(232,184,74,0.12)', borderWidth: 1, borderColor: colors.goldBorder, alignSelf: 'center' },
  chipTxt: { color: colors.gold, fontWeight: '700', fontSize: 13 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  input: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    color: colors.text,
    fontSize: 15,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  send: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.gold },
  sendTxt: { color: colors.navy, fontSize: 16, fontWeight: '900' },
  footerNote: { fontSize: 10.5, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 6 },
});
