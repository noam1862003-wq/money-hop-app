/**
 * PERF (2.1.0): Hoppy is now a flipbook of pre-cut WebP frames driven by a
 * Reanimated UI-thread frame clock — no JS setInterval, no layered Animated
 * loops, and nothing above this component re-renders while he plays.
 *
 *  - The UI thread counts 1/12 s ticks and posts at most ONE tiny message per
 *    tick to JS (scheduleOnRN); JS steps the pure HoppyMachine and sets local
 *    state of this memoised leaf only.
 *  - A 4-slot image ring keeps the NEXT two frames mounted (hidden) so Fresco /
 *    the browser has already decoded them; the visible layer is never re-sourced
 *    while on screen (no blank flash), and clip changes get a ~100 ms cross-fade.
 *  - The frame clock stops when `active` is false (screen not focused), when the
 *    app is backgrounded, or when OS reduce-motion is on (static pose).
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, withTiming, type FrameInfo } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { BLINK, CELEBRATE, CLIPS, CRAZY, HOPPY_FPS, HOPPY_FRAME_SIZE, IDLE, TAP, TALK, THINK, WALK, WAVE } from '../../assets/hoppy';
import { HoppyMachine, type ClipLengths, type FrameRef, type HoppyMode } from '../hoppy/machine';
import { FlipRing, type RingView } from '../hoppy/ring';
import { useAppActive } from '../utils/appActive';
import { colors } from '../theme';
import { useReducedMotion } from '../utils/anim';

export const MASCOT_ASPECT = HOPPY_FRAME_SIZE.width / HOPPY_FRAME_SIZE.height;
export type { HoppyMode };

const FRAME_MS = 1000 / HOPPY_FPS;
const FADE_MS = 100;
const LENGTHS: ClipLengths = {
  walk: WALK.length,
  idle: IDLE.length,
  blink: BLINK.length,
  talk: TALK.length,
  tap: TAP.length,
  crazy: CRAZY.length,
  wave: WAVE.length,
  celebrate: CELEBRATE.length,
  think: THINK.length,
};

export type HoppyBurst = 'tap' | 'wave' | 'celebrate';

/** Walk-in is a once-per-launch moment, shared by every Mascot instance. */
let walkInPlayed = false;

const srcOf = (f: FrameRef): ImageSourcePropType => CLIPS[f.clip][f.index];

export type MascotProps = {
  /** Width in dp (height follows the 480×751 frame aspect). */
  size?: number;
  /** idle | talk | think (loop) | tap/wave/celebrate (one-shot) | crazy | walk-in. */
  mode?: HoppyMode;
  /** Alias of `mode`. */
  clip?: HoppyMode;
  /** false pauses the flipbook (screen unfocused). Default true. */
  active?: boolean;
  /** Increment to play the tap reaction (e.g. when a new tip arrives). */
  tapTick?: number;
  /** One-shot overlay to play when `cueTick` (or `tapTick`) increments. */
  cue?: HoppyBurst;
  cueTick?: number;
  /** Overlay played when the mascot itself is pressed. */
  pressClip?: HoppyBurst;
  /** Play the walk-in once per app launch, the first time the mascot is active. */
  autoWalkIn?: boolean;
  onPress?: () => void;
  /** Fired when a walk-in finishes (or is skipped by a tap). */
  onSettled?: () => void;
  accessibilityLabel?: string;
  testID?: string;
};

const Layer = memo(function Layer({
  source,
  show,
  fadeIn,
  top,
}: {
  source: ImageSourcePropType;
  show: boolean;
  fadeIn: boolean;
  top: boolean;
}) {
  const op = useSharedValue(show ? 1 : 0);
  useEffect(() => {
    if (!show) op.set(0);
    else op.set(fadeIn ? withTiming(1, { duration: FADE_MS }) : 1);
  }, [show, fadeIn, op]);
  const style = useAnimatedStyle(() => ({ opacity: op.get() }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: top ? 2 : 1 }, style]}>
      <Image source={source} style={styles.img} resizeMode="cover" resizeMethod="resize" fadeDuration={0} accessible={false} />
    </Animated.View>
  );
});

function stillFor(mode: HoppyMode): ImageSourcePropType {
  if (mode === 'crazy') return CRAZY[4];
  if (mode === 'think') return THINK[30] ?? THINK[0];
  if (mode === 'wave') return WAVE[30] ?? WAVE[0];
  if (mode === 'celebrate') return CELEBRATE[30] ?? CELEBRATE[0];
  return IDLE[4];
}

function MascotImpl({
  size = 150,
  mode: modeProp,
  clip,
  active = true,
  tapTick = 0,
  cue,
  cueTick,
  pressClip = 'tap',
  autoWalkIn,
  onPress,
  onSettled,
  accessibilityLabel,
  testID,
}: MascotProps) {
  const requested: HoppyMode = modeProp ?? clip ?? 'idle';
  const reduced = useReducedMotion();
  const appActive = useAppActive();
  const [walking, setWalking] = useState(() => !!autoWalkIn && !walkInPlayed);
  const playing = active && appActive && !reduced;
  const playingRef = useRef(playing);
  const onSettledRef = useRef(onSettled);
  useEffect(() => {
    playingRef.current = playing;
    onSettledRef.current = onSettled;
  }, [playing, onSettled]);

  // Machine + ring are created once (state initialisers), then driven through methods.
  const [machine] = useState(() => {
    const m = new HoppyMachine(LENGTHS);
    m.setMode(walking ? 'walk-in' : requested === 'tap' ? 'idle' : requested);
    return m;
  });
  const [ring] = useState(() => new FlipRing<ImageSourcePropType>(machine, srcOf));
  const [view, setView] = useState<RingView<ImageSourcePropType>>(() => ring.initial());

  const emit = useCallback(
    (fade: boolean) => {
      setView(ring.next(fade));
    },
    [ring],
  );

  // Stable JS-side tick: the UI thread tells us how many 1/12 s steps elapsed.
  const onTick = useCallback(
    (n: number) => {
      if (!playingRef.current) return;
      const before = machine.current();
      const cur = machine.advance(Math.min(n, 3));
      if (cur.clip === before.clip && cur.index === before.index) return;
      // Walk→idle is pixel-identical (frame 107 == idle 4): no cross-fade there.
      emit(cur.clip !== before.clip && !(before.clip === 'walk' && cur.clip === 'idle'));
    },
    [machine, emit],
  );

  const acc = useSharedValue(0);
  const frameCb = useFrameCallback(
    useCallback(
      (info: FrameInfo) => {
        'worklet';
        const t = acc.get() + Math.min(info.timeSincePreviousFrame ?? 0, 50);
        if (t >= FRAME_MS) {
          const n = Math.floor(t / FRAME_MS);
          acc.set(t - n * FRAME_MS);
          scheduleOnRN(onTick, n);
        } else {
          acc.set(t);
        }
      },
      [acc, onTick],
    ),
    false,
  );
  useEffect(() => {
    acc.set(0);
    frameCb.setActive(playing);
  }, [playing, frameCb, acc]);

  // Settled (walk-in finished / skipped).
  useEffect(() => {
    machine.setOnSettled(() => {
      setWalking(false);
      onSettledRef.current?.();
    });
    return () => machine.setOnSettled(null);
  }, [machine]);

  // Mark the once-per-launch walk-in as consumed the first time it really plays.
  useEffect(() => {
    if (walking && playing) walkInPlayed = true;
  }, [walking, playing]);

  // Mode changes (idle ↔ talk ↔ crazy …). A same-mode re-render never restarts a clip.
  // This effect syncs an EXTERNAL state machine to props and publishes the new frame.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (walking) {
      if (machine.setMode('walk-in')) emit(false);
      return;
    }
    if (requested === 'tap') {
      const a = machine.setMode('idle');
      const b = machine.tap();
      if (a || b) emit(true);
      return;
    }
    if (machine.setMode(requested)) emit(true);
  }, [requested, walking, machine, emit]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Explicit overlay trigger (parent increments `cueTick` / legacy `tapTick`).
  const firstCue = useRef(true);
  const cueClip: HoppyBurst = cue ?? 'tap';
  const cueCount = cueTick ?? tapTick;
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (firstCue.current) {
      firstCue.current = false;
      return;
    }
    if (machine.playOverlay(cueClip)) emit(true);
  }, [cueCount, cueClip, machine, emit]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const handlePress = useCallback(() => {
    if (playingRef.current && machine.playOverlay(pressClip)) emit(true);
    onPress?.();
  }, [machine, emit, onPress, pressClip]);

  const w = size;
  const h = Math.round((size * HOPPY_FRAME_SIZE.height) / HOPPY_FRAME_SIZE.width);
  const box = useMemo(() => ({ width: w, height: h, backgroundColor: colors.navy, overflow: 'hidden' as const }), [w, h]);

  const body = reduced ? (
    <Image source={stillFor(walking ? 'idle' : requested)} style={styles.img} resizeMode="cover" accessible={false} />
  ) : (
    view.slots.map((src, i) => (
      <Layer
        key={i}
        source={src}
        show={i === view.visible || (view.fade && i === view.prev)}
        fadeIn={view.fade && i === view.visible}
        top={i === view.visible}
      />
    ))
  );

  return (
    <Pressable
      onPress={handlePress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={box}
    >
      <View style={box} pointerEvents="none">
        {body}
      </View>
    </Pressable>
  );
}

/** Memoised: re-renders only when its own props change (its frame state is local). */
const Mascot = memo(MascotImpl);
export default Mascot;

const styles = StyleSheet.create({
  img: { width: '100%', height: '100%' },
});
