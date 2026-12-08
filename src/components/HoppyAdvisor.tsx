/**
 * PERF (2.1.0): Hoppy + a text speech bubble. All motion lives inside <Mascot>
 * (UI-thread frame clock); this component only holds the current tip index and
 * a mode, and re-renders when the user taps or the data actually changes — there
 * are no intervals and no speech. Tips are shown as text in the bubble.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp, useAppStatus } from '../state/AppContext';
import { makeT } from '../i18n';
import { dailyChange } from '../api/rates';
import { pairLabel, viewTarget } from '../state/targets';
import { fmtRate, fmtSigned } from '../utils/format';
import { tap } from '../utils/haptics';
import { buildPhrases } from '../utils/phrases';
import HoppyCage from './HoppyCage';
import Mascot, { type HoppyBurst, type HoppyMode } from './Mascot';
import SpeechBubble from './SpeechBubble';

export type MascotPersona = 'normal' | 'obsessed';

type Props = {
  size?: number;
  /** When set, shown in the bubble instead of the rotating tips (e.g. a tapped target card). */
  line?: string | null;
  lineKey?: number;
  persona?: MascotPersona;
  /** false pauses the flipbook (screen not focused). */
  active?: boolean;
  /** Play the one-time walk-in the first time the home mascot becomes active. */
  autoWalkIn?: boolean;
  onGesture?: () => void;
};

const CLIP_MS: Record<HoppyBurst, number> = {
  tap: 1500, // 18 frames @ 12 fps
  wave: 5083, // 61 frames @ 12 fps
  celebrate: 5083,
};
const TAP_CYCLE: HoppyBurst[] = ['wave', 'tap', 'celebrate'];
const talkMs = (text: string) => Math.min(8000, Math.max(2600, text.length * 55));

function HoppyAdvisorImpl({ size = 150, line, lineKey, persona = 'normal', active = true, autoWalkIn, onGesture }: Props) {
  const { settings, rates, t, targets, locale } = useApp();
  const { refreshing } = useAppStatus();
  const lang = settings.lang;
  const obsessed = persona === 'obsessed';

  const phrases = useMemo(
    () => buildPhrases(lang, locale, rates, settings.featured, settings.base),
    [lang, locale, rates, settings.featured, settings.base],
  );

  // Obsession persona: a neutral, factual line about the user's first target (or the featured pair).
  const obsessedLine = useMemo(() => {
    if (!obsessed) return null;
    const tFn = makeT(lang);
    const first = rates && targets.length ? viewTarget(targets.find((x) => x.enabled) ?? targets[0], rates) : null;
    if (first && first.rate != null) {
      const vars = {
        from: first.target.from,
        to: first.target.to,
        pair: pairLabel(first.target.from, first.target.to),
        rate: fmtRate(first.rate, locale),
        target: fmtRate(first.target.threshold, locale),
        distance: fmtSigned(Math.abs(first.distance ?? 0), locale),
      };
      if (first.recommend === 'now') return tFn('obsessedHit', vars);
      const close = first.distance != null && Math.abs(first.distance) / Math.max(first.rate, 1e-9) < 0.02;
      return tFn(close ? 'obsessedClose' : 'obsessedWait', vars);
    }
    const a = settings.featured;
    const b = settings.base;
    const rate = rates && rates.latest[a] && rates.latest[b] ? rates.latest[b] / rates.latest[a] : null;
    if (rate == null) return null;
    return tFn('obsessedWatch', { from: a, to: b, pair: pairLabel(a, b), rate: fmtRate(rate, locale), target: '', distance: '' });
  }, [obsessed, lang, rates, targets, settings.featured, settings.base, locale]);

  const [idx, setIdx] = useState(0);
  const [mode, setMode] = useState<HoppyMode>(obsessed ? 'crazy' : 'idle');
  const [pressClip, setPressClip] = useState<HoppyBurst>('wave');
  const [cue, setCue] = useState<HoppyBurst>('wave');
  const [cueTick, setCueTick] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const celebrated = useRef('');
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clearTimers, []);

  const tip = line || (obsessed ? obsessedLine : null) || phrases[idx % Math.max(1, phrases.length)] || '';

  // Normal persona: talk (lips moving) for roughly as long as the bubble takes to read, then idle.
  const speakFor = useCallback((text: string, delay: number) => {
    clearTimers();
    timers.current.push(
      setTimeout(() => setMode('talk'), delay),
      setTimeout(() => setMode('idle'), delay + talkMs(text)),
    );
  }, []);

  // A new explicit line (Obsession card tapped) is a gesture too.
  useEffect(() => {
    if (!line) return;
    onGesture?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, lineKey]);

  const onPress = useCallback(() => {
    tap('medium');
    onGesture?.();
    if (obsessed) return; // crazy loop keeps running; the bubble line comes from the target data
    const next = (idx + 1) % Math.max(1, phrases.length);
    setIdx(next);
    // Mascot already plays pressClip on press; start talking when that overlay ends.
    speakFor(phrases[next] ?? '', CLIP_MS[pressClip]);
    const i = TAP_CYCLE.indexOf(pressClip);
    setPressClip(TAP_CYCLE[(i + 1) % TAP_CYCLE.length] ?? 'wave');
  }, [idx, obsessed, phrases, onGesture, speakFor, pressClip]);

  const onSettled = useCallback(() => {
    if (obsessed) return;
    // After the walk-in, tip the hat (wave) and then say the first tip.
    setCue('wave');
    setCueTick((n) => n + 1);
    speakFor(phrases[0] ?? '', CLIP_MS.wave);
  }, [obsessed, phrases, speakFor]);

  // Celebrate once when the featured rate drops (cheaper to buy) or a target is hit.
  useEffect(() => {
    if (obsessed || !rates) return;
    const ch = dailyChange(rates, settings.featured, settings.base);
    const favorableDrop = ch?.abs != null && ch.abs < 0;
    const hit = targets.some((x) => {
      if (!x.enabled) return false;
      return viewTarget(x, rates).recommend === 'now';
    });
    if (!favorableDrop && !hit) return;
    const key = `${rates.latestDate}:${settings.featured}:${settings.base}:${favorableDrop ? 'drop' : ''}:${hit ? 'hit' : ''}`;
    if (celebrated.current === key) return;
    celebrated.current = key;
    setCue('celebrate');
    setCueTick((n) => n + 1);
  }, [obsessed, rates, settings.featured, settings.base, targets]);

  const mascotMode: HoppyMode = obsessed ? 'crazy' : refreshing ? 'think' : mode;

  const mascot = (
    <Mascot
      size={size}
      mode={mascotMode}
      active={active}
      autoWalkIn={!obsessed && autoWalkIn}
      pressClip={pressClip}
      cue={cue}
      cueTick={cueTick}
      onPress={onPress}
      onSettled={onSettled}
      accessibilityLabel={t('tapHoppy')}
      testID="mascot"
    />
  );

  return (
    <View style={styles.row}>
      {obsessed ? <HoppyCage size={size}>{mascot}</HoppyCage> : mascot}
      <View style={styles.bubble}>
        {tip ? <SpeechBubble text={tip} hint={obsessed ? undefined : t('tapHoppy')} lang={lang} /> : null}
      </View>
    </View>
  );
}

// Not memoised: this component reads language, rates and tips from context.
// React.memo would skip those updates when the parent passes the same props,
// leaving the speech bubble stuck in the previous language (especially in Obsession).
export default HoppyAdvisorImpl;

const styles = StyleSheet.create({
  row: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 14 },
  bubble: { flex: 1, minWidth: 0 },
});
