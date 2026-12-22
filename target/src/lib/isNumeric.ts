import assertString from './util/assertString';
import { decimal } from './alpha';

export interface IsNumericOptions {
  no_symbols?: boolean;
  locale?: string;
}

const numericNoSymbols = /^[0-9]+$/;

const decimals: Record<string, string | undefined> = decimal;

export default function isNumeric(str: string, options?: IsNumericOptions): boolean {
  assertString(str);
  if (options && options.no_symbols) {
    return numericNoSymbols.test(str);
  }
  const locale = (options || {}).locale;
  return (new RegExp(`^[+-]?([0-9]*[${locale ? decimals[locale] : '.'}])?[0-9]+$`)).test(str);
}
