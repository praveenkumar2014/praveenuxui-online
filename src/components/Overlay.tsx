import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useFocusTrap, useScrollLock } from "@/hooks/useOverlayBehavior";
import { cn } from "@/utils/cn";

/** Module-level stack so keyboard input only reaches the top-most overlay. */
const overlayStack: string[] = [];

interface OverlayProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  labelledBy?: string;
  label?: string;
  /** Classes for the fixed positioning wrapper. */
  containerClassName?: string;
  /** Classes for the dialog panel. */
  className?: string;
  initialFocus?: RefObject<HTMLElement | null>;
  /** Extra key handling, only invoked while this overlay is the top-most one. */
  onKeyDown?: (e: KeyboardEvent) => void;
}

export function Overlay({
  open,
  onClose,
  children,
  labelledBy,
  label,
  containerClassName,
  className,
  initialFocus,
  onKeyDown,
}: OverlayProps) {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const onKeyDownRef = useRef(onKeyDown);

  useEffect(() => {
    onCloseRef.current = onClose;
    onKeyDownRef.current = onKeyDown;
  });

  useFocusTrap(panelRef, open, initialFocus);
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    overlayStack.push(id);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== id) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      onKeyDownRef.current?.(e);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const idx = overlayStack.lastIndexOf(id);
      if (idx >= 0) overlayStack.splice(idx, 1);
    };
  }, [open, id]);

  if (!open) return null;

  return createPortal(
    <div className={cn("fixed inset-0 z-50", containerClassName)}>
      <div className="absolute inset-0 animate-fade-in bg-overlay" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
        className={cn("relative outline-none", className)}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
