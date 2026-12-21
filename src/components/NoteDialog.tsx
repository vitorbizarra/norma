import { useEffect, useRef, useState } from "react";

interface Props {
  initial: string;
  editing: boolean;
  onSubmit: (text: string) => void;
  onRemove?: () => void;
  onClose: () => void;
}

/** Texto de uma nota de rodapé (explicativa ou de referência). */
export function NoteDialog({ initial, editing, onSubmit, onRemove, onClose }: Props) {
  const [text, setText] = useState(initial);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => area.current?.focus(), []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Nota de rodapé"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) onSubmit(text.trim());
        }}
      >
        <h2>{editing ? "Editar nota de rodapé" : "Nova nota de rodapé"}</h2>
        <textarea
          ref={area}
          rows={4}
          value={text}
          placeholder="Texto da nota. Vai ao pé da página, em fonte menor e espaço simples."
          onChange={(e) => setText(e.target.value)}
        />
        <p className="field-hint" style={{ margin: "8px 0 16px" }}>
          A numeração é automática e segue a ordem das notas no texto. Ctrl+Enter salva.
        </p>
        <div className="form-actions">
          {onRemove && (
            <button type="button" className="btn danger-text" onClick={onRemove}>
              Remover nota
            </button>
          )}
          <span className="tool-spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn primary" disabled={!text.trim()} onClick={() => onSubmit(text.trim())}>
            {editing ? "Salvar" : "Inserir"}
          </button>
        </div>
      </div>
    </div>
  );
}
