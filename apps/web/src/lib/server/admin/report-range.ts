/** Reports read in Jakarta days (WIB, UTC+7, no daylight saving). */
const WIB_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 86_400_000;
const DEFAULT_DAYS = 30;
const MAX_DAYS = 365;

export const jakartaDay = (d: Date): string =>
  new Date(d.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);

const isDay = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** 00:00 WIB of a Jakarta day as an instant. */
const startOf = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - WIB_OFFSET_MS);
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export type ReportRange = {
  from: string;
  to: string;
  days: number;
  /** Inclusive start instant. */
  start: Date;
  /** Exclusive end instant (00:00 WIB the day after `to`). */
  end: Date;
};

/** `?from=&to=` from the URL, defaulting to the last 30 days and capped at a year. */
export function resolveRange(input: { from?: unknown; to?: unknown }, now: Date = new Date()): ReportRange {
  const today = jakartaDay(now);
  let from = isDay(input.from) ? input.from : null;
  let to = isDay(input.to) ? input.to : null;
  if (!from || !to) {
    to = today;
    from = addDays(today, -(DEFAULT_DAYS - 1));
  }
  if (from > to) [from, to] = [to, from];
  let days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (days > MAX_DAYS) {
    from = addDays(to, -(MAX_DAYS - 1));
    days = MAX_DAYS;
  }
  return { from, to, days, start: startOf(from), end: startOf(addDays(to, 1)) };
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
