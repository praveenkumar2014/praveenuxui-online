const PREFIX = "siteseen:";

export const storageKey = (key: string) => PREFIX + key;

/** Safely read + validate a JSON value from localStorage. */
export function readStorage<T>(key: string, fallback: T, validate?: (value: unknown) => boolean): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey(key));
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (validate && !validate(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(key), JSON.stringify(value));
  } catch {
    /* Storage can be unavailable (private mode / quota) — fail silently. */
  }
}

export const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";
export const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");
