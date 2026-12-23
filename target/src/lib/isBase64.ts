import assertString from './util/assertString';
import merge from './util/merge';

const base64WithPadding = /^[A-Za-z0-9+/]+={0,2}$/;
const base64WithoutPadding = /^[A-Za-z0-9+/]+$/;
const base64UrlWithPadding = /^[A-Za-z0-9_-]+={0,2}$/;
const base64UrlWithoutPadding = /^[A-Za-z0-9_-]+$/;

export interface IsBase64Options {
  urlSafe?: boolean;
  padding?: boolean;
}

export default function isBase64(str: string, options?: IsBase64Options): boolean {
  assertString(str);
  const opts = merge(options, {
    urlSafe: false,
    padding: !options?.urlSafe,
  }) as Required<IsBase64Options>;

  if (str === '') return true;

  if (opts.padding && str.length % 4 !== 0) return false;

  let regex: RegExp;
  if (opts.urlSafe) {
    regex = opts.padding ? base64UrlWithPadding : base64UrlWithoutPadding;
  } else {
    regex = opts.padding ? base64WithPadding : base64WithoutPadding;
  }

  return (!opts.padding || str.length % 4 === 0) && regex.test(str);
}
