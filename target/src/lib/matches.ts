import assertString from './util/assertString';

export default function matches(
  str: string,
  pattern: string | RegExp,
  modifiers?: string,
): boolean {
  assertString(str);
  let regex: string | RegExp = pattern;
  if (Object.prototype.toString.call(regex) !== '[object RegExp]') {
    regex = new RegExp(regex, modifiers);
  }
  return !!str.match(regex);
}
