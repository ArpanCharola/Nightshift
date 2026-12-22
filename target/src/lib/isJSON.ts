import assertString from './util/assertString';
import includes from './util/includesArray';
import merge from './util/merge';

export type IsJSONOptions = {
  allow_primitives?: boolean;
  allow_any_value?: boolean;
};

const default_json_options: IsJSONOptions = {
  allow_primitives: false,
  allow_any_value: false,
};

export default function isJSON(str: string, options?: IsJSONOptions): boolean {
  assertString(str);
  try {
    const opts = merge(options, default_json_options);
    const obj: unknown = JSON.parse(str);

    // When allow_any_value is true, accept anything that JSON.parse successfully parses
    if (opts.allow_any_value) {
      return true;
    }

    let primitives: unknown[] = [];
    if (opts.allow_primitives) {
      primitives = [null, false, true];
    }

    return includes(primitives, obj) || (!!obj && typeof obj === 'object');
  } catch (e) { /* ignore */ }
  return false;
}
