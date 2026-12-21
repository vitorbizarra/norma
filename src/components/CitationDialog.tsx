import { useEffect, useMemo, useRef, useState } from "react";
import { formatCitation, formatReference, plain, sortReferences, type CitationMode } from "../abnt/references";
import type { Reference, Settings } from "../types";

export interface CitationValue {
  refId: string;
  mode: CitationMode;
  page: string;
}

interface Props {
  references: Reference[];
  settings: Settings;
  initial?: CitationValue;
  onSubmit: (v: CitationValue) => void;
  onRemove?: () => void;
  onClose: () => void;
  onGoToReferences: () => void;
}

export function CitationDialog({ references, settings, initial, onSubmit, onRemove, onClose, onGoToReferences }: Props) {
  const sorted = useMemo(() => sortReferences(references), [references]);
  const [query, setQuery] = useState("");
  const [refId, setRefId] = useState(initial?.refId ?? sorted[0]?.id ?? "");
  const [mode, setMode] = useState<CitationMode>(initial?.mode ?? "paren");
  const [page, setPage] = useState(initial?.page ?? "");
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => search.current?.focus(), []);

  const filtered = sorted.filter((r) => plain(formatReference(r)).toLowerCase().includes(query.toLowerCase()));
  const selected = references.find((r) => r.id === refId);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Citação"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "Enter" && selected && !(e.target instanceof HTMLButtonElement)) onSubmit({ refId, mode, page });
        }}
      >
        <h2>{initial ? "Editar citação" : "Inserir citação"}</h2>
        {references.length === 0 ? (
          <>
            <p className="muted">Cadastre primeiro a obra na lista de referências.</p>
            <div className="form-actions">
              <button type="button" className="btn" onClick={onClose}>
                Fechar
              </button>
              <button type="button" className="btn primary" onClick={onGoToReferences}>
                Ir para Referências
              </button>
            </div>
          </>
        ) : (
          <>
            <input ref={search} className="search" placeholder="Buscar referência" value={query} onChange={(e) => setQuery(e.target.value)} />
            <ul className="pick-list" role="listbox">
              {filtered.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={r.id === refId}
                    className={r.id === refId ? "is-active" : ""}
                    onClick={() => setRefId(r.id)}
                    onDoubleClick={() => onSubmit({ refId: r.id, mode, page })}
                  >
                    {plain(formatReference(r))}
                  </button>
                </li>
              ))}
            </ul>
            <div className="citation-opts">
              <div className="segmented" role="radiogroup">
                <button type="button" role="radio" aria-checked={mode === "paren"} className={mode === "paren" ? "is-active" : ""} onClick={() => setMode("paren")}>
                  Entre parênteses
                </button>
                <button type="button" role="radio" aria-checked={mode === "narrative"} className={mode === "narrative" ? "is-active" : ""} onClick={() => setMode("narrative")}>
                  No texto
                </button>
              </div>
              <label className="field inline">
                <span className="field-label">Página</span>
                <input value={page} placeholder="ex.: 15" onChange={(e) => setPage(e.target.value)} />
              </label>
            </div>
            <p className="citation-sample">{formatCitation(selected, mode, page, settings.citationStyle)}</p>
            <div className="form-actions">
              {onRemove && (
                <button type="button" className="btn danger-text" onClick={onRemove}>
                  Remover citação
                </button>
              )}
              <span className="tool-spacer" />
              <button type="button" className="btn" onClick={onClose}>
                Cancelar
              </button>
              <button type="button" className="btn primary" disabled={!selected} onClick={() => onSubmit({ refId, mode, page })}>
                {initial ? "Salvar" : "Inserir"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
