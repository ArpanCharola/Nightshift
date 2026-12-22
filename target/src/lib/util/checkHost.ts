function isRegExp(obj: unknown): obj is RegExp {
  return Object.prototype.toString.call(obj) === '[object RegExp]';
}

export default function checkHost(host: string, matches: ReadonlyArray<string | RegExp>): boolean {
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    if (host === match || (isRegExp(match) && match.test(host))) {
      return true;
    }
  }
  return false;
}
