import assertString from './util/assertString';
import isNullOrUndefined from './util/nullUndefinedCheck';
import { decimal } from './alpha';

export type IsFloatOptions = {
  locale?: string;
  min?: number | null;
  max?: number | null;
  lt?: number | null;
  gt?: number | null;
};

const decimalSeparators: Record<string, string> = decimal;

export default function isFloat(str: string, options?: IsFloatOptions): boolean {
  assertString(str);
  const opts: IsFloatOptions = options || {};
  const separator = opts.locale ? decimalSeparators[opts.locale] : '.';
  const float = new RegExp(`^(?:[-+])?(?:[0-9]+)?(?:\\${separator}[0-9]*)?(?:[eE][\\+\\-]?(?:[0-9]+))?$`);
  if (str === '' || str === '.' || str === ',' || str === '-' || str === '+') {
    return false;
  }
  const value = Number.parseFloat(str.replace(',', '.'));
  return float.test(str) &&
    (!opts.hasOwnProperty('min') || isNullOrUndefined(opts.min) || value >= Number(opts.min)) &&
    (!opts.hasOwnProperty('max') || isNullOrUndefined(opts.max) || value <= Number(opts.max)) &&
    (!opts.hasOwnProperty('lt') || isNullOrUndefined(opts.lt) || value < Number(opts.lt)) &&
    (!opts.hasOwnProperty('gt') || isNullOrUndefined(opts.gt) || value > Number(opts.gt));
}

export const locales: string[] = Object.keys(decimal);
