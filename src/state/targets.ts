import { pairRate, pairSeries, type RatesData } from '../api/rates';
import { loadJSON, saveJSON } from '../utils/storage';

export type TargetSide = 'below' | 'above';

export type Target = {
  id: string;
  from: string;
  to: string;
  threshold: number;
  side: TargetSide;
  enabled: boolean;
  createdAt: number;
  inZone: boolean;
  zoneEnteredAt?: number;
  notifiedAt?: number;
  convertedAt?: number;
  missed: boolean;
};

export type TargetEvent = {
  type: 'crossed' | 'missed';
  target: Target;
  rate: number;
};

export const TARGETS_KEY = 'mh:targets:v1';

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function loadTargets(): Promise<Target[]> {
  const raw = await loadJSON<Target[]>(TARGETS_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter((t) => t && typeof t.from === 'string' && typeof t.to === 'string' && typeof t.threshold === 'number');
}

export async function saveTargets(targets: Target[]): Promise<void> {
  await saveJSON(TARGETS_KEY, targets);
}

export function isInZone(rate: number, t: Pick<Target, 'threshold' | 'side'>): boolean {
  return t.side === 'below' ? rate <= t.threshold : rate >= t.threshold;
}

/** Signed distance: positive means still on the "wait" side of the target. */
export function distanceToTarget(rate: number, t: Pick<Target, 'threshold' | 'side'>): number {
  return t.side === 'below' ? rate - t.threshold : t.threshold - rate;
}

export type TargetView = {
  target: Target;
  rate: number | null;
  inZone: boolean;
  distance: number | null;
  recommend: 'now' | 'wait' | 'unknown';
  missed: boolean;
};

export function viewTarget(t: Target, rates: RatesData | null): TargetView {
  const rate = rates ? pairRate(rates.latest, t.from, t.to) : null;
  if (rate == null) {
    return { target: t, rate: null, inZone: false, distance: null, recommend: 'unknown', missed: t.missed };
  }
  const inZone = isInZone(rate, t);
  return {
    target: t,
    rate,
    inZone,
    distance: distanceToTarget(rate, t),
    recommend: inZone ? 'now' : 'wait',
    missed: t.missed && !inZone,
  };
}

/**
 * Update zone / missed / crossing flags from the latest rates (and a short
 * history window, so a cheap print that happened while the app was closed
 * can still be marked as missed).
 */
export function evaluateTargets(
  targets: Target[],
  rates: RatesData,
  now = Date.now(),
): { targets: Target[]; events: TargetEvent[] } {
  const events: TargetEvent[] = [];
  const next = targets.map((t) => {
    if (!t.enabled) return t;
    const rate = pairRate(rates.latest, t.from, t.to);
    if (rate == null) return t;
    const inZone = isInZone(rate, t);
    const copy: Target = { ...t, inZone };

    if (inZone && !t.inZone) {
      copy.zoneEnteredAt = now;
      copy.convertedAt = undefined;
      copy.missed = false;
      if (!t.notifiedAt || (t.zoneEnteredAt && t.notifiedAt < t.zoneEnteredAt)) {
        // new entry — will notify
      }
      events.push({ type: 'crossed', target: copy, rate });
    } else if (!inZone && t.inZone) {
      if (!t.convertedAt) {
        copy.missed = true;
        events.push({ type: 'missed', target: copy, rate });
      }
    }

    // History fallback: if we never watched the entry live, but the last week
    // traded through the target and we are now back out, mark as missed.
    if (!inZone && !copy.missed && !t.convertedAt) {
      const createdDay = new Date(t.createdAt).toISOString().slice(0, 10);
      const series = pairSeries(rates.history, t.from, t.to, 8);
      const wasIn = series.some((p) => p.date >= createdDay && isInZone(p.value, t));
      if (wasIn) {
        copy.missed = true;
        events.push({ type: 'missed', target: copy, rate });
      }
    }

    return copy;
  });
  return { targets: next, events };
}

export function markConverted(targets: Target[], id: string, now = Date.now()): Target[] {
  return targets.map((t) => (t.id === id ? { ...t, convertedAt: now, missed: false } : t));
}

export function markNotified(targets: Target[], id: string, now = Date.now()): Target[] {
  return targets.map((t) => (t.id === id ? { ...t, notifiedAt: now } : t));
}

export function pairLabel(from: string, to: string): string {
  return `${from}/${to}`;
}
