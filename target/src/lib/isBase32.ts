import assertString from './util/assertString';
import merge from './util/merge';

const base32 = /^[A-Z2-7]+=*$/;
const crockfordBase32 = /^[A-HJKMNP-TV-Z0-9]+$/;

type IsBase32Options = {
  crockford?: boolean;
};

const defaultBase32Options: IsBase32Options = {
  crockford: false,
};

export default function isBase32(str: string, options?: IsBase32Options): boolean {
  assertString(str);
  const opts = merge(options, defaultBase32Options);

  if (opts.crockford) {
    return crockfordBase32.test(str);
  }

  return str.length % 8 === 0 && base32.test(str);
}
