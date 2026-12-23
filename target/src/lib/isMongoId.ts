import assertString from './util/assertString';

import isHexadecimal from './isHexadecimal';

export default function isMongoId(str: string): boolean {
  assertString(str);
  return isHexadecimal(str) && str.length === 24;
}
