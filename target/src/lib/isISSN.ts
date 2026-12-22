import assertString from './util/assertString';

const issn = '^\\d{4}-?\\d{3}[\\dX]$';

export type IsISSNOptions = {
  require_hyphen?: boolean;
  case_sensitive?: boolean;
};

export default function isISSN(str: string, options: IsISSNOptions = {}): boolean {
  assertString(str);
  const pattern = options.require_hyphen ? issn.replace('?', '') : issn;
  const testIssn = options.case_sensitive ? new RegExp(pattern) : new RegExp(pattern, 'i');
  if (!testIssn.test(str)) {
    return false;
  }
  const digits = str.replace('-', '').toUpperCase();
  let checksum = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = digits[i];
    checksum += (digit === 'X' ? 10 : +digit) * (8 - i);
  }
  return checksum % 11 === 0;
}
