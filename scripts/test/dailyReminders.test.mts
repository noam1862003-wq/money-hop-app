import assert from 'node:assert/strict';
import {
  upcomingSunFriOccurrences,
  dailyReminderId,
  localIsoDate,
  nextOccurrenceForExpoWeekday,
  dateFromTrigger,
  earliestTriggerDate,
  buildDailyReminderPayload,
} from '../../src/utils/dailyReminders.ts';

// Saturday 28 Nov 2026 19:00 local — next should be Sunday 29 Nov 17:30, no Saturday.
const saturday = new Date(2026, 10, 28, 19, 0, 0, 0);
assert.equal(saturday.getDay(), 6);
const next6 = upcomingSunFriOccurrences({ hour: 17, minute: 30 }, saturday, 6);
assert.equal(next6.length, 6);
assert.deepEqual(
  next6.map((d) => [d.getDay(), d.getDate(), d.getHours(), d.getMinutes()]),
  [
    [0, 29, 17, 30], // Sun 29
    [1, 30, 17, 30], // Mon 30
    [2, 1, 17, 30], // Tue Dec 1
    [3, 2, 17, 30],
    [4, 3, 17, 30],
    [5, 4, 17, 30], // Fri Dec 4
  ],
);
assert.ok(next6.every((d) => d.getDay() !== 6));
assert.equal(dailyReminderId(next6[0]!), 'mh-daily-2026-11-29');
assert.equal(localIsoDate(next6[0]!), '2026-11-29');

// Friday 17:00 — same-day 17:30 is still ahead.
const fridayAfternoon = new Date(2026, 10, 27, 17, 0, 0, 0);
assert.equal(fridayAfternoon.getDay(), 5);
const fromFri = upcomingSunFriOccurrences({ hour: 17, minute: 30 }, fridayAfternoon, 1);
assert.equal(fromFri[0]!.getDay(), 5);
assert.equal(fromFri[0]!.getDate(), 27);

// Friday 17:31 — skip to Sunday.
const fridayEvening = new Date(2026, 10, 27, 17, 31, 0, 0);
const afterFri = upcomingSunFriOccurrences({ hour: 17, minute: 30 }, fridayEvening, 1);
assert.equal(afterFri[0]!.getDay(), 0);
assert.equal(afterFri[0]!.getDate(), 29);

// Expo weekday 1 = Sunday
const sun = nextOccurrenceForExpoWeekday(1, 17, 30, saturday);
assert.equal(sun.getDay(), 0);
assert.equal(sun.getDate(), 29);

// date trigger value in the future is used; past is ignored
const future = saturday.getTime() + 60_000;
assert.deepEqual(dateFromTrigger({ type: 'date', value: future }, saturday)?.getTime(), future);
assert.equal(dateFromTrigger({ type: 'date', value: saturday.getTime() - 1000 }, saturday), null);

const earliest = earliestTriggerDate(
  [
    { type: 'date', value: saturday.getTime() + 120_000 },
    { type: 'date', value: saturday.getTime() + 60_000 },
  ],
  saturday,
);
assert.equal(earliest?.getTime(), saturday.getTime() + 60_000);


// Copy modes (Noam's dollar examples: target 3.55, side below)
assert.equal(buildDailyReminderPayload({
  hasTarget: false, rate: 3.62, threshold: 3.55, side: 'below', prevRate: 3.65, stale: false, rateDate: '2026-11-27',
}).mode, 'generic');
assert.equal(buildDailyReminderPayload({
  hasTarget: true, rate: null, threshold: 3.55, side: 'below', prevRate: null, stale: true, rateDate: null,
}).mode, 'generic');
const hit = buildDailyReminderPayload({
  hasTarget: true, rate: 3.54, threshold: 3.55, side: 'below', prevRate: 3.62, stale: false, rateDate: '2026-11-28',
});
assert.equal(hit.mode, 'hit');
const gap = buildDailyReminderPayload({
  hasTarget: true, rate: 3.62, threshold: 3.55, side: 'below', prevRate: 3.65, stale: false, rateDate: '2026-11-27',
});
assert.equal(gap.mode, 'gap');
assert.ok(gap.gap != null && Math.abs(gap.gap - 0.07) < 1e-9);
const away = buildDailyReminderPayload({
  hasTarget: true, rate: 3.7, threshold: 3.55, side: 'below', prevRate: 3.62, stale: false, rateDate: '2026-11-28',
});
assert.equal(away.mode, 'away');
const staleGap = buildDailyReminderPayload({
  hasTarget: true, rate: 3.62, threshold: 3.55, side: 'below', prevRate: 3.65, stale: true, rateDate: '2026-11-26',
});
assert.equal(staleGap.mode, 'gap');
assert.equal(staleGap.stale, true);
assert.equal(staleGap.rateDate, '2026-11-26');

console.log('dailyReminders OK');
