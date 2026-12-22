import assertString from './util/assertString';

export interface IsLengthOptions {
  min?: number;
  max?: number;
  discreteLengths?: number[];
}

/* eslint-disable prefer-rest-params */
export default function isLength(str: string, options?: IsLengthOptions | number): boolean {
  assertString(str);
  let min: number;
  let max: number | undefined;

  if (typeof (options) === 'object') {
    min = options.min || 0;
    max = options.max;
  } else { // backwards compatibility: isLength(str, min [, max])
    min = (arguments[1] as number | undefined) || 0;
    max = arguments[2] as number | undefined;
  }

  const presentationSequences = str.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g) || [];
  const surrogatePairs = str.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g) || [];
  const len = str.length - presentationSequences.length - surrogatePairs.length;
  const isInsideRange = len >= min && (typeof max === 'undefined' || len <= max);

  if (isInsideRange && typeof options === 'object' && Array.isArray(options.discreteLengths)) {
    return options.discreteLengths.some((discreteLen) => discreteLen === len);
  }

  return isInsideRange;
}
