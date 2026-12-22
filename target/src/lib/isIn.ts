import assertString from './util/assertString';
import toString from './util/toString';

type HasOwn = { hasOwnProperty(key: string): boolean };
type HasIndexOf = { indexOf(value: string): number };

export default function isIn(str: string, options?: unknown): boolean {
  assertString(str);
  if (Object.prototype.toString.call(options) === '[object Array]') {
    const source = options as Record<string, unknown>;
    const array: string[] = [];
    for (const i in source) {
      // https://github.com/gotwarlost/istanbul/blob/master/ignoring-code-for-coverage.md#ignoring-code-for-coverage-purposes
      // istanbul ignore else
      if ({}.hasOwnProperty.call(source, i)) {
        array[Number(i)] = toString(source[i]);
      }
    }
    return array.indexOf(str) >= 0;
  } else if (typeof options === 'object') {
    return (options as HasOwn).hasOwnProperty(str);
  } else if (options && typeof (options as HasIndexOf).indexOf === 'function') {
    return (options as HasIndexOf).indexOf(str) >= 0;
  }
  return false;
}
