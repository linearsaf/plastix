import { assertNonNegative, assertPositive } from '../shared/assert.ts';

export type ShipDateInput = {
  now: Date;
  /** print seconds already queued ahead of this order */
  queueSeconds: number;
  /** print seconds of this order */
  jobSeconds: number;
  /** printer hours available per working day */
  printHoursPerDay: number;
  /** working weekdays, 0 = Sunday … 6 = Saturday */
  workDays: readonly number[];
  /** non-working dates, `YYYY-MM-DD` (Jakarta) */
  holidays: readonly string[];
};

const JAKARTA_OFFSET_MS = 7 * 3_600_000; // WIB, no DST
const DAY_MS = 86_400_000;

const isoDay = (utcMidnight: number) => new Date(utcMidnight).toISOString().slice(0, 10);

/**
 * Estimated ship date (Jakarta calendar `YYYY-MM-DD`): the queue plus this job are printed over
 * consecutive working days starting today (or the next working day), and the parcel ships on the
 * working day after printing finishes.
 */
export function estimateShipDate(input: ShipDateInput): string {
  assertNonNegative('queueSeconds', input.queueSeconds);
  assertNonNegative('jobSeconds', input.jobSeconds);
  assertPositive('printHoursPerDay', input.printHoursPerDay);
  if (input.workDays.length === 0) throw new RangeError('workDays must not be empty');

  const holidays = new Set(input.holidays);
  const isWorking = (day: number) =>
    input.workDays.includes(new Date(day).getUTCDay()) && !holidays.has(isoDay(day));

  // Jakarta-local midnight expressed as a UTC timestamp of that calendar date.
  let day = Math.floor((input.now.getTime() + JAKARTA_OFFSET_MS) / DAY_MS) * DAY_MS;
  const nextWorking = (from: number) => {
    let d = from;
    for (let guard = 0; !isWorking(d); guard++) {
      if (guard > 366) throw new RangeError('no working day within a year');
      d += DAY_MS;
    }
    return d;
  };

  const printDays = Math.max(
    1,
    Math.ceil((input.queueSeconds + input.jobSeconds) / (input.printHoursPerDay * 3600)),
  );
  day = nextWorking(day);
  for (let i = 1; i < printDays; i++) day = nextWorking(day + DAY_MS);
  return isoDay(nextWorking(day + DAY_MS));
}
