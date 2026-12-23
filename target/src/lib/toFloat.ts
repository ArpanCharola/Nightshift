import isFloat from './isFloat';

export default function toFloat(str: string): number {
  if (!isFloat(str)) return Number.NaN;

  return Number.parseFloat(str);
}
