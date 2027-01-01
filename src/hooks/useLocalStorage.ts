import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { readStorage, storageKey, writeStorage } from "@/lib/storage";

/** useState that persists to localStorage and stays in sync across tabs. */
export function useLocalStorage<T>(
  key: string,
  initial: T,
  validate?: (value: unknown) => boolean,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => readStorage(key, initial, validate));

  useEffect(() => {
    writeStorage(key, value);
  }, [key, value]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey(key)) setValue(readStorage(key, initial, validate));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
    // `initial` / `validate` are treated as static for a given key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return [value, setValue];
}
