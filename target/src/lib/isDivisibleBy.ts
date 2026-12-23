import assertString from './util/assertString';
import toFloat from './toFloat';

export default function isDivisibleBy(str: string, num: string | number): boolean {
  assertString(str);
  return toFloat(str) % Number.parseInt(String(num), 10) === 0;
}
