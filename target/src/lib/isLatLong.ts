import assertString from './util/assertString';
import merge from './util/merge';
import includes from './util/includesString';

const lat = /^\(?[+-]?(90(\.0+)?|[1-8]?\d(\.\d+)?)$/;
const long = /^\s?[+-]?(180(\.0+)?|1[0-7]\d(\.\d+)?|\d{1,2}(\.\d+)?)\)?$/;

const latDMS = /^(([1-8]?\d)\D+([1-5]?\d|60)\D+([1-5]?\d|60)(\.\d+)?|90\D+0\D+0)\D+[NSns]?$/i;
const longDMS = /^\s*([1-7]?\d{1,2}\D+([1-5]?\d|60)\D+([1-5]?\d|60)(\.\d+)?|180\D+0\D+0)\D+[EWew]?$/i;

export type IsLatLongOptions = {
  checkDMS?: boolean;
};

const defaultLatLongOptions: Readonly<IsLatLongOptions> = {
  checkDMS: false,
};

export default function isLatLong(str: string, options?: IsLatLongOptions): boolean {
  assertString(str);
  const opts = merge(options, defaultLatLongOptions) as IsLatLongOptions;

  if (!includes(str, ',')) return false;
  const [first = '', second = ''] = str.split(',');
  if ((first.startsWith('(') && !second.endsWith(')'))
    || (second.endsWith(')') && !first.startsWith('('))) return false;

  if (opts.checkDMS) {
    return latDMS.test(first) && longDMS.test(second);
  }
  return lat.test(first) && long.test(second);
}
