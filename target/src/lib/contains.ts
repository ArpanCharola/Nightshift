import assertString from './util/assertString';
import toString from './util/toString';
import merge from './util/merge';

type ContainsOptions = {
  ignoreCase: boolean;
  minOccurrences: number;
};

const defaultContainsOptions: ContainsOptions = {
  ignoreCase: false,
  minOccurrences: 1,
};

export default function contains(str: string, elem: unknown, options?: Partial<ContainsOptions>): boolean {
  assertString(str);
  const opts = merge(options, defaultContainsOptions);
  const minOccurrences = Number(opts.minOccurrences);

  if (opts.ignoreCase) {
    return str.toLowerCase().split(toString(elem).toLowerCase()).length > minOccurrences;
  }

  return str.split(toString(elem)).length > minOccurrences;
}
