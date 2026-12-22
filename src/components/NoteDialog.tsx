import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";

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
    <Dialog
      label="Nota de rodapé"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) onSubmit(text.trim());
      }}
    >
        <h2>{editing ? "Editar nota de rodapé" : "Nova nota de rodapé"}</h2>
        <textarea
          aria-label="Texto da nota"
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
    </Dialog>
  );
}
