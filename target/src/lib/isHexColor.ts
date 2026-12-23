import assertString from './util/assertString';
import merge from './util/merge';

const hexcolor = /^#?([0-9A-F]{3}|[0-9A-F]{4}|[0-9A-F]{6}|[0-9A-F]{8})$/i;
const hexcolor_with_prefix = /^#([0-9A-F]{3}|[0-9A-F]{4}|[0-9A-F]{6}|[0-9A-F]{8})$/i;

export interface IsHexColorOptions {
  require_hashtag?: boolean;
}

const default_is_hexcolor_options: Readonly<Required<IsHexColorOptions>> = {
  require_hashtag: false,
};

export default function isHexColor(str: string, options?: IsHexColorOptions): boolean {
  assertString(str);
  const opts = merge(options, default_is_hexcolor_options) as IsHexColorOptions;

  const hexcolor_regex = opts.require_hashtag
    ? hexcolor_with_prefix
    : hexcolor;
  return hexcolor_regex.test(str);
}
