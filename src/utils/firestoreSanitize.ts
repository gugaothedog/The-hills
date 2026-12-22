/**
 * Recursively removes keys with `undefined` values from plain objects so
 * Firestore `setDoc` / `updateDoc` calls never throw
 * `Unsupported field value: undefined`.
 * Preserves Firebase FieldValue sentinels (e.g. `serverTimestamp()`) and Date objects.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }

  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    // Preserve non-plain objects such as Firestore FieldValue sentinels or Dates
    return value;
  }

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val !== undefined) {
      result[key] = stripUndefinedDeep(val);
    }
  }
  return result as T;
}

/**
 * Normalizes Firestore Timestamp objects (`toDate()` or `{ seconds }`), Dates,
 * epoch numbers, or strings into an ISO-8601 string without throwing on runtime objects.
 */
export function toIsoTimestampString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  if (value && typeof value === 'object') {
    const maybeTs = value as { toDate?: () => Date; seconds?: unknown };
    if (typeof maybeTs.toDate === 'function') {
      try {
        const d = maybeTs.toDate();
        if (d instanceof Date && Number.isFinite(d.getTime())) {
          return d.toISOString();
        }
      } catch {
        // Fall through to seconds check
      }
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      return new Date(maybeTs.seconds * 1000).toISOString();
    }
  }
  return fallback;
}

export function formatTimestampShort(value: unknown, length = 16): string {
  const iso = toIsoTimestampString(value, '');
  if (!iso) return '—';
  return iso.slice(0, length).replace('T', ' ');
}

