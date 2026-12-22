import assertString from './util/assertString';

const imeiRegexWithoutHyphens = /^[0-9]{15}$/;
const imeiRegexWithHyphens = /^\d{2}-\d{6}-\d{6}-\d{1}$/;

export type IsIMEIOptions = {
  allow_hyphens?: boolean;
};

export default function isIMEI(str: string, options?: IsIMEIOptions): boolean {
  assertString(str);
  const opts: IsIMEIOptions = options || {};

  // default regex for checking imei is the one without hyphens
  let imeiRegex = imeiRegexWithoutHyphens;

  if (opts.allow_hyphens) {
    imeiRegex = imeiRegexWithHyphens;
  }

  if (!imeiRegex.test(str)) {
    return false;
  }

  const digits = str.replace(/-/g, '');

  let sum = 0;
  let mul = 2;
  const l = 14;

  for (let i = 0; i < l; i++) {
    const digit = digits.substring(l - i - 1, l - i);
    const tp = Number.parseInt(digit, 10) * mul;
    if (tp >= 10) {
      sum += (tp % 10) + 1;
    } else {
      sum += tp;
    }
    if (mul === 1) {
      mul += 1;
    } else {
      mul -= 1;
    }
  }
  const chk = ((10 - (sum % 10)) % 10);
  if (chk !== Number.parseInt(digits.substring(14, 15), 10)) {
    return false;
  }
  return true;
}
