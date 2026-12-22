import assertString from './util/assertString';

export default function isLowercase(str: string): boolean {
  assertString(str);
  return str === str.toLowerCase();
}
