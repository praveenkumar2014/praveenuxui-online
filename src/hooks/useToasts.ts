import { useCallback, useRef, useState } from "react";
import type { ToastMessage } from "@/types";

export function useToasts(duration = 2800) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string) => {
      const id = ++idRef.current;
      setToasts((list) => [...list.slice(-2), { id, message }]);
      window.setTimeout(() => dismiss(id), duration);
    },
    [dismiss, duration],
  );

  return { toasts, notify, dismiss };
}
