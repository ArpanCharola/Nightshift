import rtrim from './rtrim';
import ltrim from './ltrim';

export default function trim(str: string, chars?: string): string {
  return rtrim(ltrim(str, chars), chars);
}
