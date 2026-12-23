import assertString from './util/assertString';
import merge from './util/merge';

export type IsFQDNOptions = {
  require_tld?: boolean;
  allow_underscores?: boolean;
  allow_trailing_dot?: boolean;
  allow_numeric_tld?: boolean;
  allow_wildcard?: boolean;
  ignore_max_length?: boolean;
};

const default_fqdn_options: Readonly<Required<IsFQDNOptions>> = {
  require_tld: true,
  allow_underscores: false,
  allow_trailing_dot: false,
  allow_numeric_tld: false,
  allow_wildcard: false,
  ignore_max_length: false,
};

export default function isFQDN(str: string, options?: IsFQDNOptions): boolean {
  assertString(str);
  const opts = merge(options, { ...default_fqdn_options }) as Required<IsFQDNOptions>;
  let value: string = str;

  /* Remove the optional trailing dot before checking validity */
  if (opts.allow_trailing_dot && value[value.length - 1] === '.') {
    value = value.substring(0, value.length - 1);
  }

  /* Remove the optional wildcard before checking validity */
  if (opts.allow_wildcard === true && value.indexOf('*.') === 0) {
    value = value.substring(2);
  }

  const parts: string[] = value.split('.');
  const tld: string = parts[parts.length - 1];

  if (opts.require_tld) {
    // disallow fqdns without tld
    if (parts.length < 2) {
      return false;
    }

    if (!opts.allow_numeric_tld && !/^([a-z\u00A1-\u00A8\u00AA-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]{2,}|xn[a-z0-9-]{2,})$/i.test(tld)) {
      return false;
    }

    // disallow spaces
    if (/\s/.test(tld)) {
      return false;
    }
  }

  // reject numeric TLDs
  if (!opts.allow_numeric_tld && /^\d+$/.test(tld)) {
    return false;
  }

  return parts.every((part: string): boolean => {
    if (part.length > 63 && !opts.ignore_max_length) {
      return false;
    }

    if (!/^[a-z_\u00a1-\uffff0-9-]+$/i.test(part)) {
      return false;
    }

    // disallow full-width chars
    if (/[\uff01-\uff5e]/.test(part)) {
      return false;
    }

    // disallow parts starting or ending with hyphen
    if (/^-|-$/.test(part)) {
      return false;
    }

    if (!opts.allow_underscores && /_/.test(part)) {
      return false;
    }

    return true;
  });
}
