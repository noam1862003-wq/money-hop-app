import { HoppyMachine, CRAZY_LOOP_START, IDLE_SETTLE_FRAME } from '../../src/hoppy/machine.ts';
import assert from 'node:assert/strict';
const len = { walk: 108, idle: 7, blink: 5, talk: 53, tap: 18, crazy: 73, wave: 61, celebrate: 61, think: 61 };
let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// walk-in plays 0..107 once then settles to idle@4 and fires onSettled once
{
  const m = new HoppyMachine(len, rng); let settled = 0; m.setOnSettled(() => settled++);
  assert.ok(m.setMode('walk-in')); assert.deepEqual(m.current(), { clip: 'walk', index: 0 });
  assert.equal(m.setMode('walk-in'), false, 're-request is a no-op');
  for (let i = 0; i < 107; i++) m.advance();
  assert.deepEqual(m.current(), { clip: 'walk', index: 107 });
  const f = m.advance(); assert.deepEqual(f, { clip: 'idle', index: IDLE_SETTLE_FRAME }); assert.equal(settled, 1);
  for (let i = 0; i < 500; i++) m.advance(); assert.equal(settled, 1);
  const m2 = new HoppyMachine(len, rng); m2.setMode('walk-in'); m2.advance(108); assert.equal(m2.current().index, IDLE_SETTLE_FRAME);
  assert.equal(m2.setMode('idle'), false, 'post-settle idle request must not restart'); assert.equal(m2.current().index, IDLE_SETTLE_FRAME);
}
// tap during walk skips to idle, plays tap 0..17 once, then resumes idle
{
  const m = new HoppyMachine(len, rng); m.setMode('walk-in'); m.advance(10);
  assert.ok(m.tap()); assert.deepEqual(m.current(), { clip: 'tap', index: 0 });
  for (let i = 1; i < 18; i++) assert.deepEqual(m.advance(), { clip: 'tap', index: i });
  assert.equal(m.advance().clip, 'idle');
}
// idle ping-pongs within 0..6, blinks at a sane cadence and returns to idle
{
  const m = new HoppyMachine(len, rng); m.setMode('idle'); const blinks: number[] = []; let prev = m.current(); let seenMax = 0, seenMin = 99;
  for (let t = 0; t < 1200; t++) { const f = m.advance(); if (f.clip === 'blink' && prev.clip !== 'blink') blinks.push(t);
    if (f.clip === 'idle') { seenMax = Math.max(seenMax, f.index); seenMin = Math.min(seenMin, f.index); assert.ok(Math.abs(f.index - (prev.clip === 'idle' ? prev.index : f.index)) <= 1); }
    assert.ok(f.index >= 0 && f.index < len[f.clip]); prev = f; }
  assert.equal(seenMax, 6); assert.equal(seenMin, 0);
  const gaps = blinks.slice(1).map((b, i) => b - blinks[i]); assert.ok(blinks.length > 10, 'blinks ' + blinks.length);
  assert.ok(Math.min(...gaps) >= 24 + 4 && Math.max(...gaps) <= 60 + 6, JSON.stringify([Math.min(...gaps), Math.max(...gaps)]));
}
// crazy: intro 0..72 once, then loops CRAZY_LOOP_START..72 forever; tap ignored
{
  const m = new HoppyMachine(len, rng); m.setMode('crazy'); const seen = new Set<number>();
  for (let t = 0; t < 400; t++) { const f = m.advance(); assert.equal(f.clip, 'crazy'); if (t > 80) seen.add(f.index); }
  assert.equal(Math.min(...seen), CRAZY_LOOP_START); assert.equal(Math.max(...seen), 72); assert.equal(m.tap(), false);
}
// talk loops; switching mode resets; peek matches advance (no blink in 5-step lookahead right after setMode)
{
  const m = new HoppyMachine(len, rng); m.setMode('talk'); for (let i = 0; i < 52; i++) m.advance(); assert.equal(m.current().index, 52);
  assert.equal(m.advance().index, 0);
  m.setMode('idle'); const pk = [1, 2, 3].map((k) => m.peek(k)); const real = [1, 2, 3].map(() => m.advance()); assert.deepEqual(pk, real);
}

// wave and celebrate are one-shot overlays, then the frozen base resumes
{
  const m = new HoppyMachine(len, rng); m.setMode('idle');
  assert.ok(m.wave()); assert.deepEqual(m.current(), { clip: 'wave', index: 0 });
  for (let i = 1; i < 61; i++) assert.deepEqual(m.advance(), { clip: 'wave', index: i });
  assert.equal(m.advance().clip, 'idle');
  assert.ok(m.celebrate()); assert.deepEqual(m.current(), { clip: 'celebrate', index: 0 });
  for (let i = 1; i < 61; i++) assert.equal(m.advance().clip, 'celebrate');
  assert.equal(m.advance().clip, 'idle');
  assert.ok(m.setMode('wave')); // setMode routes to the overlay
}
// think loops like talk; leaving think returns to idle; crazy still ignores overlays
{
  const m = new HoppyMachine(len, rng); m.setMode('think');
  assert.deepEqual(m.current(), { clip: 'think', index: 0 });
  for (let i = 0; i < 60; i++) m.advance();
  assert.equal(m.current().index, 60);
  assert.equal(m.advance().index, 0);
  assert.ok(m.setMode('idle')); assert.equal(m.current().clip, 'idle');
  const c = new HoppyMachine(len, rng); c.setMode('crazy');
  assert.equal(c.wave(), false); assert.equal(c.celebrate(), false); assert.equal(c.current().clip, 'crazy');
}
console.log('machine OK');
