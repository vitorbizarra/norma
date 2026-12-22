import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

interface Props {
  label: string;
  wide?: boolean;
  onClose: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  children: ReactNode;
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Diálogo modal: recebe o foco ao abrir, prende o Tab e devolve o foco ao fechar. */
export function Dialog({ label, wide, onClose, onKeyDown, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const items = () => Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => {
      if (document.activeElement === document.body) opener?.focus?.();
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        className={`modal${wide ? " wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            return onClose();
          }
          if (e.key === "Tab") {
            const list = items();
            const i = list.indexOf(document.activeElement as HTMLElement);
            const edge = e.shiftKey ? i <= 0 : i === list.length - 1;
            if (list.length && edge) {
              e.preventDefault();
              list[e.shiftKey ? list.length - 1 : 0].focus();
            }
            return;
          }
          onKeyDown?.(e);
        }}
      >
        {children}
      </div>
    </div>
  );
}
