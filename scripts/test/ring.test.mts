import { HoppyMachine } from '../../src/hoppy/machine.ts';
import { FlipRing } from '../../src/hoppy/ring.ts';
import assert from 'node:assert/strict';
const len = { walk: 108, idle: 7, blink: 5, talk: 53, tap: 18, crazy: 73, wave: 61, celebrate: 61, think: 61 };
let seed = 3; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const m = new HoppyMachine(len, rng); const key = (f: any) => `${f.clip}:${f.index}`;
const ring = new FlipRing<string>(m, key);
m.setMode('walk-in');
let v = ring.next(false);
let prevView = v;
for (let t = 0; t < 700; t++) {
  if (t === 150) { m.tap(); }            // interrupt mid-walk
  if (t === 300) { m.setMode('talk'); }
  if (t === 420) { m.setMode('idle'); }
  if (t === 520) { m.setMode('crazy'); }
  const before = m.current(); const cur = m.advance(1);
  v = ring.next(cur.clip !== before.clip);
  // 1. the slot on screen shows exactly the machine's current frame
  assert.equal(v.slots[v.visible], key(cur), `t=${t}`);
  // 2. the previous visible slot still holds the previous frame (so cross-fade source is intact)
  assert.equal(v.slots[v.prev], prevView.slots[prevView.visible], `prev t=${t}`);
  // 3. the visible slot was not re-sourced while it was visible before (it differs from prev slot)
  assert.notEqual(v.visible, v.prev);
  // 4. next frame is already preloaded in the slot that becomes visible next (when uninterrupted)
  prevView = v;
}
// preload: with no interruption, the slot that becomes visible next already holds its frame
const m2 = new HoppyMachine(len, rng); m2.setMode('talk'); const r2 = new FlipRing<string>(m2, key); let w = r2.next(false);
for (let i = 0; i < 60; i++) { const nextSlot = (w.visible + 1) % 4; const pre = w.slots[nextSlot]; m2.advance(1); w = r2.next(false); assert.equal(w.visible, nextSlot); assert.equal(pre, key(m2.current())); }
console.log('ring OK');
