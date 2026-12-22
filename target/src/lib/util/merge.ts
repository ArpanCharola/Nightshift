export default function merge(
  obj: unknown = {},
  defaults?: Record<string, unknown> | null,
): Record<string, unknown> {
  const target: Record<string, unknown> =
    typeof obj !== 'object' || obj === null ? {} : (obj as Record<string, unknown>);
  for (const key in defaults) {
    if (typeof target[key] === 'undefined') {
      target[key] = defaults[key];
    }
  }
  return target;
}
