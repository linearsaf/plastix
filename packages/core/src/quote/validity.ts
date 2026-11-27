import { assertPositiveInteger } from '../shared/assert.ts';

const DAY_MS = 86_400_000;

/** Quotes are locked at checkout; before that they expire `validityDays` after creation. */
export function quoteExpiresAt(createdAt: Date, validityDays: number): Date {
  assertPositiveInteger('validityDays', validityDays);
  return new Date(createdAt.getTime() + validityDays * DAY_MS);
}

export function isQuoteValid(createdAt: Date, now: Date, validityDays: number): boolean {
  return now.getTime() < quoteExpiresAt(createdAt, validityDays).getTime();
}
