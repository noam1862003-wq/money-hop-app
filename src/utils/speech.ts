/**
 * 2.1.0: Hoppy no longer speaks. Text-to-speech (and every Google TTS install
 * prompt) is disabled; this module is kept only so the old call sites compile.
 * The `expo-speech` native module is intentionally not imported anywhere, so
 * nothing in the app can trigger a voice-data prompt.
 */

/** Feature gate. Flip only if speech is deliberately brought back. */
export const SPEECH_ENABLED = false;

export type SpeakHandlers = {
  onStart?: () => void;
  onDone?: () => void;
  onBoundary?: (ev: { charIndex: number; charLength?: number }) => void;
};

/** No-op. Completes immediately so callers never wait on audio that will not play. */
export function speak(_text: string, _lang?: string, handlers?: SpeakHandlers): void {
  handlers?.onDone?.();
}

export function stopSpeaking(): void {
  // nothing to stop
}
