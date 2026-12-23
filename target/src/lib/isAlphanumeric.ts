import assertString from './util/assertString';
import { alphanumeric } from './alpha';

export interface AlphanumericOptions {
  ignore?: string | RegExp;
}

const patterns: Readonly<Record<string, RegExp>> = alphanumeric;

export default function isAlphanumeric(
  _str: string,
  locale: string = 'en-US',
  options: AlphanumericOptions = {},
): boolean {
  assertString(_str);

  let str = _str;
  const { ignore } = options;

  if (ignore) {
    if (ignore instanceof RegExp) {
      str = str.replace(ignore, '');
    } else if (typeof ignore === 'string') {
      str = str.replace(new RegExp(`[${ignore.replace(/[-[\]{}()*+?.,\\^$|#\\s]/g, '\\$&')}]`, 'g'), ''); // escape regex for ignore
    } else {
      throw new Error('ignore should be instance of a String or RegExp');
    }
  }

  if (locale in patterns) {
    return patterns[locale].test(str);
  }
  throw new Error(`Invalid locale '${locale}'`);
}

export const locales: string[] = Object.keys(alphanumeric);
