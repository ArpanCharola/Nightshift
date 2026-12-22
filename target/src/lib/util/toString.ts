export default function toString(input: unknown): string {
  let value: unknown = input;
  if (typeof value === 'object' && value !== null) {
    if (typeof value.toString === 'function') {
      value = value.toString();
    } else {
      value = '[object Object]';
    }
  } else if (
    value === null ||
    typeof value === 'undefined' ||
    (Number.isNaN(Number(value)) && !(value as { length?: unknown }).length)
  ) {
    value = '';
  }
  return String(value);
}
