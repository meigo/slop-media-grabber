/**
 * The key `step` places from `key` in `keys` (0: the key itself), stopping at the ends. If `key` is no longer
 * in the list, `lastIndex` (where it was) stands in for it. null when the list is empty.
 */
export function neighbour(keys: string[], key: string, step: number, lastIndex = 0): string | null {
  if (!keys.length) return null;
  const at = keys.indexOf(key);
  const from = at >= 0 ? at : Math.min(lastIndex, keys.length - 1) - (step > 0 ? 1 : 0);
  return keys[Math.max(0, Math.min(keys.length - 1, from + step))];
}
