/**
 * Build RegExp object from an array
 * of multiple/multi-line regexp parts
 *
 * @param parts
 * @param flags
 * @return RegExp object
 */
export default function multilineRegexp(parts: readonly string[], flags?: string): RegExp {
  const regexpAsStringLiteral = parts.join('');

  return new RegExp(regexpAsStringLiteral, flags);
}
