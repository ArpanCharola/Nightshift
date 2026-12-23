import merge from './util/merge';

type HourFormat = 'hour24' | 'hour12';
type TimeMode = 'default' | 'withSeconds' | 'withOptionalSeconds';

export type IsTimeOptions = {
  hourFormat?: HourFormat;
  mode?: TimeMode;
};

type ResolvedTimeOptions = {
  hourFormat: HourFormat;
  mode: TimeMode;
};

const default_time_options: ResolvedTimeOptions = {
  hourFormat: 'hour24',
  mode: 'default',
};

const formats: Record<HourFormat, Record<TimeMode, RegExp>> = {
  hour24: {
    default: /^([01]?[0-9]|2[0-3]):([0-5][0-9])$/,
    withSeconds: /^([01]?[0-9]|2[0-3]):([0-5][0-9]):([0-5][0-9])$/,
    withOptionalSeconds: /^([01]?[0-9]|2[0-3]):([0-5][0-9])(?::([0-5][0-9]))?$/,
  },
  hour12: {
    default: /^(0?[1-9]|1[0-2]):([0-5][0-9]) (A|P)M$/,
    withSeconds: /^(0?[1-9]|1[0-2]):([0-5][0-9]):([0-5][0-9]) (A|P)M$/,
    withOptionalSeconds: /^(0?[1-9]|1[0-2]):([0-5][0-9])(?::([0-5][0-9]))? (A|P)M$/,
  },
};

export default function isTime(input: unknown, options?: IsTimeOptions): boolean {
  const resolved = merge(options, default_time_options) as ResolvedTimeOptions;
  if (typeof input !== 'string') return false;
  return formats[resolved.hourFormat][resolved.mode].test(input);
}
