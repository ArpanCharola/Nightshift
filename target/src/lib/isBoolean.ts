import assertString from './util/assertString';
import includes from './util/includesArray';

type IsBooleanOptions = {
  loose?: boolean;
};

const defaultOptions: IsBooleanOptions = { loose: false };
const strictBooleans: string[] = ['true', 'false', '1', '0'];
const looseBooleans: string[] = [...strictBooleans, 'yes', 'no'];

export default function isBoolean(str: string, options: IsBooleanOptions = defaultOptions): boolean {
  assertString(str);

  if (options.loose) {
    return includes(looseBooleans, str.toLowerCase());
  }

  return includes(strictBooleans, str);
}
