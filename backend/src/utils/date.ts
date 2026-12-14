import type { RecurrenceFrequency } from '../types/index.js';

export function nowIso(): string {
  return new Date().toISOString();
}

export function addMinutesIso(iso: string, minutes: number): string {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() + minutes);
  return d.toISOString();
}

export function subtractMinutesIso(iso: string, minutes: number): string {
  return addMinutesIso(iso, -minutes);
}

/**
 * Generates occurrence start/end ISO pairs in UTC while preserving the local wall-clock time
 * of the initial start date (BR-22, BR-24).
 */
export function generateRecurrenceDates(params: {
  startAtIso: string;
  endAtIso: string | null;
  frequency: RecurrenceFrequency;
  intervalValue: number;
  daysOfWeek?: number[] | null;
  dayOfMonth?: number | null;
  untilDate?: string | null;
  occurrenceLimit?: number | null;
}): Array<{ startAt: string; endAt: string | null }> {
  const start = new Date(params.startAtIso);
  const durationMs = params.endAtIso ? new Date(params.endAtIso).getTime() - start.getTime() : 0;
  const maxOccurrences = Math.min(params.occurrenceLimit || 30, 90);
  const until = params.untilDate ? new Date(`${params.untilDate}T23:59:59.999Z`) : null;
  const results: Array<{ startAt: string; endAt: string | null }> = [];

  const interval = Math.max(1, params.intervalValue || 1);

  if (params.frequency === 'WEEKLY' && params.daysOfWeek && params.daysOfWeek.length > 0) {
    // daysOfWeek uses 0 (Sun) .. 6 (Sat) or 1..7; normalize 7 -> 0
    const allowedDays = new Set(params.daysOfWeek.map((d) => d % 7));
    const cursor = new Date(start);
    const startWeekBase = new Date(start);
    startWeekBase.setHours(0, 0, 0, 0);

    for (let dayOffset = 0; dayOffset < 365 && results.length < maxOccurrences; dayOffset++) {
      const candidate = new Date(start);
      candidate.setDate(start.getDate() + dayOffset);
      if (until && candidate > until) break;

      const weeksElapsed = Math.floor(dayOffset / 7);
      if (weeksElapsed % interval === 0 && allowedDays.has(candidate.getDay())) {
        const endIso = params.endAtIso ? new Date(candidate.getTime() + durationMs).toISOString() : null;
        results.push({ startAt: candidate.toISOString(), endAt: endIso });
      }
    }
    return results.length > 0 ? results : [{ startAt: start.toISOString(), endAt: params.endAtIso }];
  }

  let current = new Date(start);
  for (let i = 0; i < maxOccurrences; i++) {
    if (until && current > until) break;
    const endIso = params.endAtIso ? new Date(current.getTime() + durationMs).toISOString() : null;
    results.push({ startAt: current.toISOString(), endAt: endIso });

    const next = new Date(current);
    if (params.frequency === 'DAILY') {
      next.setDate(next.getDate() + interval);
    } else if (params.frequency === 'WEEKLY') {
      next.setDate(next.getDate() + 7 * interval);
    } else if (params.frequency === 'MONTHLY') {
      const targetDay = params.dayOfMonth || start.getDate();
      next.setMonth(next.getMonth() + interval);
      const maxDayInMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, maxDayInMonth));
    }
    current = next;
  }

  return results;
}
