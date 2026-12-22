import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

interface Props {
  label: string;
  wide?: boolean;
  /** "full" ocupa quase toda a janela; "settings" tem altura fixa, para não pular ao trocar de seção. */
  size?: "full" | "settings";
  onClose: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  children: ReactNode;
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Diálogo modal: recebe o foco ao abrir, prende o Tab e devolve o foco ao fechar. */
export function Dialog({ label, wide, size, onClose, onKeyDown, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const items = () => Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => {
      if (document.activeElement === document.body) opener?.focus?.();
    };
  }, []);

  // O item em foco pode sumir (um botão "Excluir", por exemplo); sem foco dentro, o Esc e o Tab não chegariam aqui.
  useEffect(() => {
    if (document.activeElement === document.body) box.current?.focus();
  });

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        className={`modal${wide ? " wide" : ""}${size ? ` ${size}` : ""}`}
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
