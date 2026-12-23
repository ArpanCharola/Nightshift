import assertString from './util/assertString';

export type HashAlgorithm =
  | 'md5'
  | 'md4'
  | 'sha1'
  | 'sha256'
  | 'sha384'
  | 'sha512'
  | 'ripemd128'
  | 'ripemd160'
  | 'tiger128'
  | 'tiger160'
  | 'tiger192'
  | 'crc32'
  | 'crc32b';

const lengths: Readonly<Record<HashAlgorithm, number>> = {
  md5: 32,
  md4: 32,
  sha1: 40,
  sha256: 64,
  sha384: 96,
  sha512: 128,
  ripemd128: 32,
  ripemd160: 40,
  tiger128: 32,
  tiger160: 40,
  tiger192: 48,
  crc32: 8,
  crc32b: 8,
};

export default function isHash(str: string, algorithm: HashAlgorithm | (string & {})): boolean {
  assertString(str);
  const length: number | undefined = (lengths as Readonly<Partial<Record<string, number>>>)[algorithm];
  const hash = new RegExp(`^[a-fA-F0-9]{${length}}$`);
  return hash.test(str);
}
