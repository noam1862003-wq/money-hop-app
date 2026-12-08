/**
 * Hoppy flipbook state machine — pure TypeScript, no React, no assets.
 *
 * Perf note: the machine is driven by a 12 Hz tick (see Mascot.tsx) and only
 * ever answers "which frame of which clip is on screen". It never touches React
 * state itself, so it is cheap to step and trivial to unit test.
 *
 *  base mode  : idle (ping-pong loop + random blinks) | talk (loop) |
 *               crazy (intro once, then loop a seam-matched section) |
 *               walk-in (plays once, then settles into idle) |
 *               think (loop — Nabi "thinking" / a quiet refresh)
 *  overlay    : tap | wave | celebrate (one-shot) | blink (one-shot) —
 *               played on top of the base mode; the base cursor is frozen
 *               while it plays.
 */
export type HoppyMode = 'idle' | 'talk' | 'tap' | 'crazy' | 'walk-in' | 'wave' | 'celebrate' | 'think';
export type ClipName = 'walk' | 'idle' | 'blink' | 'talk' | 'tap' | 'crazy' | 'wave' | 'celebrate' | 'think';
export type OverlayClip = 'tap' | 'blink' | 'wave' | 'celebrate';
export type FrameRef = { clip: ClipName; index: number };
export type ClipLengths = Record<ClipName, number>;

type BaseMode = 'idle' | 'talk' | 'crazy' | 'walk-in' | 'think';

/** Walk's last frame is pixel-identical to idle frame 4, so settle there. */
export const IDLE_SETTLE_FRAME = 4;
/** Crazy: frames 0–3 put the goggles on; looping 21→end has the smallest visual seam. */
export const CRAZY_LOOP_START = 21;
/** Random blink spacing, in frames (12 fps → roughly 2–5 s). */
export const BLINK_MIN = 24;
export const BLINK_MAX = 60;

type BaseCursor = { mode: BaseMode; i: number; dir: 1 | -1 };
type Overlay = { clip: OverlayClip; i: number } | null;
type State = { base: BaseCursor; overlay: Overlay; blinkIn: number };

export class HoppyMachine {
  private s: State;
  private requested: HoppyMode | null = null;
  private settledCb: (() => void) | null = null;

  private readonly len: ClipLengths;
  private readonly rng: () => number;

  constructor(len: ClipLengths, rng: () => number = Math.random) {
    this.len = len;
    this.rng = rng;
    this.s = { base: { mode: 'idle', i: 0, dir: 1 }, overlay: null, blinkIn: this.nextBlink() };
  }

  /** Called once when walk-in finishes (or is skipped by a tap) and the machine settles into idle. */
  setOnSettled(cb: (() => void) | null): void {
    this.settledCb = cb;
  }

  /** @internal used by step() */
  fireSettled(): void {
    this.settledCb?.();
  }

  private nextBlink(): number {
    return BLINK_MIN + Math.floor(this.rng() * (BLINK_MAX - BLINK_MIN + 1));
  }

  /** Frame currently on screen. */
  current(): FrameRef {
    return frameOf(this.s);
  }

  /** The base mode currently playing (walk-in reports 'idle' once settled). */
  get mode(): BaseMode {
    return this.s.base.mode;
  }

  /**
   * Switch the base mode. Re-requesting the mode that was last requested is a
   * no-op (so re-renders never restart a clip). 'tap' / 'wave' / 'celebrate'
   * are one-shot overlays and may be re-triggered.
   */
  setMode(mode: HoppyMode): boolean {
    if (mode === 'tap' || mode === 'wave' || mode === 'celebrate') return this.playOverlay(mode);
    if (this.requested === mode) return false;
    this.requested = mode;
    this.s = { ...this.s, overlay: null, base: { mode, i: 0, dir: 1 } };
    if (mode === 'idle') this.s.blinkIn = this.nextBlink();
    return true;
  }

  /** Play a one-shot overlay. Ignored while crazy (keeps the goggle loop intact). */
  playOverlay(clip: 'tap' | 'wave' | 'celebrate'): boolean {
    if (this.s.base.mode === 'crazy') return false;
    if (this.s.base.mode === 'walk-in') {
      // Tapping (or waving) during the walk skips straight to a settled idle, then reacts.
      this.s.base = { mode: 'idle', i: IDLE_SETTLE_FRAME, dir: 1 };
      this.requested = 'idle';
      this.fireSettled();
    }
    this.s.overlay = { clip, i: 0 };
    return true;
  }

  /** Play the tap reaction once. Ignored while crazy (keeps the goggle loop intact). */
  tap(): boolean {
    return this.playOverlay('tap');
  }

  wave(): boolean {
    return this.playOverlay('wave');
  }

  celebrate(): boolean {
    return this.playOverlay('celebrate');
  }

  /** Advance by `n` frames (n > 1 when the JS thread was late: frames are skipped, never queued). */
  advance(n = 1): FrameRef {
    for (let k = 0; k < n; k++) this.s = step(this.s, this.len, this.rng, true, this);
    // Walk-in settled into idle by itself: a later setMode('idle') must not restart it.
    if (this.requested === 'walk-in' && this.s.base.mode === 'idle') this.requested = 'idle';
    return frameOf(this.s);
  }

  /** The frame `k` steps ahead assuming nothing interrupts (used to warm the image ring). */
  peek(k: number): FrameRef {
    let st: State = { base: { ...this.s.base }, overlay: this.s.overlay ? { ...this.s.overlay } : null, blinkIn: this.s.blinkIn };
    for (let j = 0; j < k; j++) st = step(st, this.len, this.rng, false, null);
    return frameOf(st);
  }
}

function frameOf(s: State): FrameRef {
  if (s.overlay) return { clip: s.overlay.clip, index: s.overlay.i };
  const b = s.base;
  switch (b.mode) {
    case 'walk-in':
      return { clip: 'walk', index: b.i };
    case 'talk':
      return { clip: 'talk', index: b.i };
    case 'crazy':
      return { clip: 'crazy', index: b.i };
    case 'think':
      return { clip: 'think', index: b.i };
    default:
      return { clip: 'idle', index: b.i };
  }
}

/** One 1/12 s step. `commit=false` is a pure lookahead (no rng, no events). */
function step(s: State, len: ClipLengths, rng: () => number, commit: boolean, owner: HoppyMachine | null): State {
  // Overlay (tap / wave / celebrate / blink): plays through, then the frozen base cursor resumes.
  if (s.overlay) {
    const i = s.overlay.i + 1;
    if (i < len[s.overlay.clip]) return { ...s, overlay: { clip: s.overlay.clip, i } };
    return { ...s, overlay: null };
  }
  const b = s.base;
  switch (b.mode) {
    case 'walk-in': {
      const i = b.i + 1;
      if (i < len.walk) return { ...s, base: { ...b, i } };
      if (commit) owner?.fireSettled();
      return { ...s, base: { mode: 'idle', i: IDLE_SETTLE_FRAME, dir: 1 } };
    }
    case 'talk':
      return { ...s, base: { ...b, i: (b.i + 1) % len.talk } };
    case 'think':
      return { ...s, base: { ...b, i: (b.i + 1) % len.think } };
    case 'crazy': {
      const i = b.i + 1;
      return { ...s, base: { ...b, i: i < len.crazy ? i : Math.min(CRAZY_LOOP_START, len.crazy - 1) } };
    }
    default: {
      // idle: ping-pong so there is never a pop at the loop seam.
      const last = len.idle - 1;
      let dir = b.dir;
      let i = b.i + dir;
      if (i >= last) {
        i = last;
        dir = -1;
      } else if (i <= 0) {
        i = 0;
        dir = 1;
      }
      let blinkIn = s.blinkIn - 1;
      if (blinkIn <= 0) {
        if (commit) {
          return { base: { mode: 'idle', i, dir }, overlay: { clip: 'blink', i: 0 }, blinkIn: BLINK_MIN + Math.floor(rng() * (BLINK_MAX - BLINK_MIN + 1)) };
        }
        blinkIn = BLINK_MAX; // lookahead: don't guess a blink
      }
      return { base: { mode: 'idle', i, dir }, overlay: null, blinkIn };
    }
  }
}
