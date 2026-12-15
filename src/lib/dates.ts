/** ISO calendar dates ("YYYY-MM-DD") without time zones. */
export type Day = string;

const DAY_MS = 86_400_000;

export function parseDay(day: Day): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error(`Invalid date: ${day}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function makeDay(y: number, m: number, d: number): Day {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function toEpochDay(day: Day): number {
  const { y, m, d } = parseDay(day);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

function fromEpochDay(n: number): Day {
  const date = new Date(n * DAY_MS);
  return makeDay(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Number of days from a to b (b - a). */
export function daysBetween(a: Day, b: Day): number {
  return toEpochDay(b) - toEpochDay(a);
}

export function addDays(day: Day, n: number): Day {
  return fromEpochDay(toEpochDay(day) + n);
}

/** Same calendar day n years later; 29 February becomes 28 February in common years. */
export function addYears(day: Day, n: number): Day {
  const { y, m, d } = parseDay(day);
  const year = y + n;
  return makeDay(year, m, Math.min(d, daysInMonth(year, m)));
}

/** Today's date in the user's local time zone. */
export function today(): Day {
  const now = new Date();
  return makeDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Accepts "YYYY-MM-DD…" strings and Date objects; returns the calendar day in UTC. */
export function toDay(value: string | Date | null | undefined): Day | null {
  if (!value) return null;
  if (typeof value === "string") {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
    if (match) return match[1];
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return makeDay(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function* eachDay(from: Day, to: Day): Generator<Day> {
  for (let n = toEpochDay(from), end = toEpochDay(to); n <= end; n++) yield fromEpochDay(n);
}
