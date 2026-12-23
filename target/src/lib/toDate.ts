import assertString from './util/assertString';

export default function toDate(date: string): Date | null {
  assertString(date);

  const parsed = Date.parse(date);
  return !Number.isNaN(Number(parsed)) ? new Date(parsed) : null;
}
