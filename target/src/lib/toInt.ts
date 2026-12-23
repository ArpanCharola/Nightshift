import assertString from './util/assertString';

export default function toInt(str: string, radix?: number): number {
  assertString(str);
  return Number.parseInt(str, radix || 10);
}
