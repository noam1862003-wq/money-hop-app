/**
 * 4-slot image ring bookkeeping for the flipbook (pure, generic over the image type).
 *
 * Slot layout per displayed frame `s`: slot s%4 shows the current frame, slots
 * (s+1)%4 and (s+2)%4 are pre-loaded with the next two frames (hidden), and slot
 * (s+3)%4 keeps the previous frame so it can cross-fade out. The visible slot is
 * never re-sourced while on screen, so there is no blank flash between frames.
 */
import type { FrameRef, HoppyMachine } from './machine';

export type RingView<S> = { slots: S[]; visible: number; prev: number; fade: boolean };

export const RING_SIZE = 4;

export class FlipRing<S> {
  private seq = 0;
  private visible = 0;
  private slots: S[];
  private readonly machine: HoppyMachine;
  private readonly srcOf: (f: FrameRef) => S;

  constructor(machine: HoppyMachine, srcOf: (f: FrameRef) => S) {
    this.machine = machine;
    this.srcOf = srcOf;
    this.slots = [];
    const cur = srcOf(machine.current());
    this.slots = [cur, srcOf(machine.peek(1)), srcOf(machine.peek(2)), cur];
  }

  initial(): RingView<S> {
    return { slots: this.slots.slice(), visible: 0, prev: 0, fade: false };
  }

  /** Call after the machine moved: re-targets slots and returns the new view. */
  next(fade: boolean): RingView<S> {
    this.seq += 1;
    const s = this.seq;
    const vis = s % RING_SIZE;
    this.slots[vis] = this.srcOf(this.machine.current());
    this.slots[(s + 1) % RING_SIZE] = this.srcOf(this.machine.peek(1));
    this.slots[(s + 2) % RING_SIZE] = this.srcOf(this.machine.peek(2));
    const prev = this.visible;
    this.visible = vis;
    return { slots: this.slots.slice(), visible: vis, prev, fade };
  }
}
