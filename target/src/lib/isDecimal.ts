import merge from './util/merge';
import assertString from './util/assertString';
import includes from './util/includesArray';
import { decimal } from './alpha';

export interface IsDecimalOptions {
  force_decimal?: boolean;
  decimal_digits?: string;
  locale?: string;
}

const decimalSymbols: Record<string, string> = decimal;

function decimalRegExp(options: Required<IsDecimalOptions>): RegExp {
  const regExp = new RegExp(`^[-+]?([0-9]+)?(\\${decimalSymbols[options.locale]}[0-9]{${options.decimal_digits}})${options.force_decimal ? '' : '?'}$`);
  return regExp;
}

const default_decimal_options: Required<IsDecimalOptions> = {
  force_decimal: false,
  decimal_digits: '1,',
  locale: 'en-US',
};

const blacklist: readonly string[] = ['', '-', '+'];

export default function isDecimal(str: string, options?: IsDecimalOptions): boolean {
  assertString(str);
  const opts = merge(options, default_decimal_options) as Required<IsDecimalOptions>;
  if (opts.locale in decimal) {
    return !includes(blacklist, str.replace(/ /g, '')) && decimalRegExp(opts).test(str);
  }
  throw new Error(`Invalid locale '${opts.locale}'`);
}
