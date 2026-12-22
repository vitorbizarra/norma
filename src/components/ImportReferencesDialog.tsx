import { FolderOpen, X } from "lucide-react";
import { useRef, useState } from "react";
import { formatReference } from "../abnt/references";
import { decodeText, findDuplicates, parseReferences, type Candidate } from "../import/references";
import type { Reference } from "../types";
import { Dialog } from "./Dialog";
import { RunsView } from "./RunsView";

interface Props {
  references: Reference[];
  onImport: (refs: Reference[]) => void;
  onClose: () => void;
}

const DUPLICATE = { document: "já está na sua lista", file: "repetida no arquivo" };

/** Lê BibTeX ou RIS e mostra o que veio, antes de entrar na lista de referências. */
export function ImportReferencesDialog({ references, onImport, onClose }: Props) {
  const [source, setSource] = useState("");
  const [items, setItems] = useState<Candidate[] | null>(null);
  const [unreadable, setUnreadable] = useState<string[]>([]);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const read = (text: string) => {
    try {
      const parsed = parseReferences(text);
      const found = findDuplicates(parsed.items, references);
      setItems(found);
      setUnreadable(parsed.unreadable);
      // Repetidas e sem título ficam de fora, até alguém marcar.
      setChosen(new Set(found.flatMap((c, i) => (c.duplicate || !c.ref.title ? [] : [i]))));
      setError("");
      heading.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const toggle = (i: number) => {
    const next = new Set(chosen);
    if (!next.delete(i)) next.add(i);
    setChosen(next);
  };
  const all = !!items?.length && chosen.size === items.length;

  return (
    <Dialog label="Importar referências" wide onClose={onClose}>
      <div className="modal-head">
        <h2 ref={heading} tabIndex={-1}>
          {items ? "Conferir referências" : "Importar referências"}
        </h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      {!items ? (
        <>
          <p className="muted update-text">
            Abra um arquivo BibTeX (.bib) ou RIS (.ris), como os do Zotero, do Mendeley, do Google Acadêmico e da SciELO, ou cole o conteúdo.
          </p>
          <button type="button" className="btn" onClick={() => input.current?.click()}>
            <FolderOpen size={15} strokeWidth={1.6} /> Escolher arquivo
          </button>
          <label className="field import-paste">
            <span className="field-label">Ou cole aqui</span>
            <textarea rows={7} spellCheck={false} value={source} placeholder="@article{…}" onChange={(e) => setSource(e.target.value)} />
          </label>
          <input
            ref={input}
            type="file"
            accept=".bib,.bibtex,.ris,.txt"
            aria-label="Arquivo de referências"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) read(decodeText(await file.arrayBuffer()));
            }}
          />
        </>
      ) : (
        <>
          <p className="muted update-text" role="status">
            {items.length === 1 ? "1 referência encontrada" : `${items.length} referências encontradas`}, {chosen.size} para importar. Depois, dá para
            editar cada uma na lista.
          </p>
          {unreadable.length > 0 && (
            <p className="update-text update-error">
              Não foi possível ler: {unreadable.slice(0, 5).join(", ")}
              {unreadable.length > 5 && ` e mais ${unreadable.length - 5}`}.
            </p>
          )}
          {items.length > 0 && (
            <>
              <label className="import-all">
                <input type="checkbox" checked={all} onChange={() => setChosen(all ? new Set() : new Set(items.keys()))} /> Marcar todas
              </label>
              <ul className="import-list">
                {items.map((c, i) => (
                  <li key={c.ref.id}>
                    <label>
                      <input type="checkbox" checked={chosen.has(i)} onChange={() => toggle(i)} />
                      <span>
                        <RunsView runs={formatReference(c.ref)} />
                        {(c.duplicate || c.notes.length > 0) && (
                          <span className="import-note">
                            {c.duplicate && <strong>{DUPLICATE[c.duplicate]}</strong>}
                            {c.duplicate && c.notes.length > 0 && "; "}
                            {c.notes.join("; ")}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {error && (
        <p className="update-text update-error" role="alert">
          {error}
        </p>
      )}

      <div className="form-actions">
        {items && (
          <button type="button" className="btn" onClick={() => (setItems(null), heading.current?.focus())}>
            Voltar
          </button>
        )}
        <span className="tool-spacer" />
        <button type="button" className="btn" onClick={onClose}>
          Cancelar
        </button>
        {items ? (
          <button type="button" className="btn primary" disabled={!chosen.size} onClick={() => onImport(items.filter((_, i) => chosen.has(i)).map((c) => c.ref))}>
            {chosen.size === 1 ? "Importar 1 referência" : `Importar ${chosen.size} referências`}
          </button>
        ) : (
          <button type="button" className="btn primary" disabled={!source.trim()} onClick={() => read(source)}>
            Continuar
          </button>
        )}
      </div>
    </Dialog>
  );
}
