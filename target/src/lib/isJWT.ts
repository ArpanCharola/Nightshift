import assertString from './util/assertString';
import isBase64 from './isBase64';

export default function isJWT(str: string): boolean {
  assertString(str);

  const dotSplit = str.split('.');
  const len = dotSplit.length;

  if (len !== 3) {
    return false;
  }

  return dotSplit.reduce<boolean>((acc, currElem) => acc && isBase64(currElem, { urlSafe: true }), true);
}
