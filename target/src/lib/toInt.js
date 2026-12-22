import assertString from './util/assertString';

export default function toInt(str, radix) {
  assertString(str);
  return Number.parseInt(str, radix || 10);
}
