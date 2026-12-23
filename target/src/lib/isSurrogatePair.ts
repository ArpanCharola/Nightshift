import assertString from './util/assertString';

const surrogatePair = /[\uD800-\uDBFF][\uDC00-\uDFFF]/;

export default function isSurrogatePair(str: string): boolean {
  assertString(str);
  return surrogatePair.test(str);
}
