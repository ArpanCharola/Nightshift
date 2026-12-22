import assertString from './util/assertString';

export default function toDate(date) {
  assertString(date);

  date = Date.parse(date);
  return !Number.isNaN(Number(date)) ? new Date(date) : null;
}
