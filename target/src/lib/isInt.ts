import assertString from './util/assertString';
import isNullOrUndefined from './util/nullUndefinedCheck';

const int = /^(?:[-+]?(?:0|[1-9][0-9]*))$/;
const intLeadingZeroes = /^[-+]?[0-9]+$/;

export type IsIntOptions = {
  allow_leading_zeroes?: boolean;
  min?: number | null;
  max?: number | null;
  lt?: number | null;
  gt?: number | null;
};

export default function isInt(str: string, options?: IsIntOptions): boolean {
  assertString(str);
  const opts: IsIntOptions = options || {};

  // Get the regex to use for testing, based on whether
  // leading zeroes are allowed or not.
  const regex = opts.allow_leading_zeroes === false ? int : intLeadingZeroes;
  const value = Number(str);

  // Check min/max/lt/gt
  const minCheckPassed = (!opts.hasOwnProperty('min') || isNullOrUndefined(opts.min) || value >= Number(opts.min));
  const maxCheckPassed = (!opts.hasOwnProperty('max') || isNullOrUndefined(opts.max) || value <= Number(opts.max));
  const ltCheckPassed = (!opts.hasOwnProperty('lt') || isNullOrUndefined(opts.lt) || value < Number(opts.lt));
  const gtCheckPassed = (!opts.hasOwnProperty('gt') || isNullOrUndefined(opts.gt) || value > Number(opts.gt));

  return regex.test(str) && minCheckPassed && maxCheckPassed && ltCheckPassed && gtCheckPassed;
}
