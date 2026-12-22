import { Download, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { disambiguate, emptyReference, formatReference, REF_TYPES, sortReferences } from "../abnt/references";
import { ImportReferencesDialog } from "../components/ImportReferencesDialog";
import { RunsView } from "../components/RunsView";
import { lookupWork } from "../api";
import { parseCode, readLookup } from "../import/lookup";
import { findDuplicates } from "../import/references";
import type { Person, Reference, RefType } from "../types";

interface Props {
  references: Reference[];
  /** Ids das referências citadas no texto. */
  cited: Set<string>;
  onChange: (refs: Reference[]) => void;
  onNotice: (text: string) => void;
}

type FieldKey = keyof Omit<Reference, "id" | "type" | "authors" | "editors">;

const FIELDS: Record<RefType, [FieldKey, string, string?][]> = {
  livro: [
    ["title", "Título"],
    ["subtitle", "Subtítulo"],
    ["edition", "Edição", "2"],
    ["city", "Local", "São Paulo"],
    ["publisher", "Editora"],
    ["year", "Ano"],
    ["doi", "DOI"],
    ["url", "Disponível em (se on-line)"],
    ["accessed", "Acesso em"],
  ],
  capitulo: [
    ["title", "Título do capítulo"],
    ["container", "Título do livro"],
    ["edition", "Edição"],
    ["city", "Local"],
    ["publisher", "Editora"],
    ["year", "Ano"],
    ["pages", "Páginas", "15-32"],
    ["doi", "DOI"],
    ["url", "Disponível em"],
    ["accessed", "Acesso em"],
  ],
  artigo: [
    ["title", "Título do artigo"],
    ["subtitle", "Subtítulo"],
    ["container", "Periódico"],
    ["city", "Local de publicação"],
    ["volume", "Volume"],
    ["number", "Número"],
    ["pages", "Páginas", "33-45"],
    ["month", "Mês", "mar."],
    ["year", "Ano"],
    ["doi", "DOI"],
    ["url", "Disponível em"],
    ["accessed", "Acesso em"],
  ],
  academico: [
    ["title", "Título"],
    ["subtitle", "Subtítulo"],
    ["year", "Ano"],
    ["thesisType", "Tipo do trabalho", "Dissertação (Mestrado em Educação)"],
    ["institution", "Instituição", "Universidade de São Paulo"],
    ["city", "Local"],
    ["url", "Disponível em"],
    ["accessed", "Acesso em"],
  ],
  livre: [],
  site: [
    ["title", "Título da página"],
    ["publisher", "Site ou instituição responsável"],
    ["city", "Local"],
    ["year", "Ano"],
    ["url", "Disponível em"],
    ["accessed", "Acesso em"],
  ],
};

function PeopleEditor({ label, people, onChange }: { label: string; people: Person[]; onChange: (p: Person[]) => void }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {people.map((p, i) => (
        <div className="person-row" key={i}>
          <input
            aria-label={`Sobrenome ${i + 1}`}
            placeholder="Sobrenome"
            value={p.last}
            onChange={(e) => onChange(people.map((x, j) => (j === i ? { ...x, last: e.target.value } : x)))}
          />
          <input
            aria-label={`Prenome ${i + 1}`}
            placeholder="Prenome"
            value={p.first}
            onChange={(e) => onChange(people.map((x, j) => (j === i ? { ...x, first: e.target.value } : x)))}
          />
          <button type="button" className="icon-btn" aria-label={`Remover autor ${i + 1}`} title="Remover" onClick={() => onChange(people.filter((_, j) => j !== i))}>
            <X size={15} strokeWidth={1.6} />
          </button>
        </div>
      ))}
      <button type="button" className="link-btn" onClick={() => onChange([...people, { last: "", first: "" }])}>
        <Plus size={14} strokeWidth={1.6} /> Adicionar autor
      </button>
    </div>
  );
}

/** Preenche o formulário a partir de um DOI ou ISBN; nada é salvo sem passar por ele. */
function CodeLookup({ existing, onFound }: { existing: Reference[]; onFound: (r: Reference) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const search = async () => {
    if (busy || !code.trim()) return;
    setBusy(true);
    setError("");
    setFound("");
    try {
      const { kind, value } = parseCode(code);
      const item = readLookup(await lookupWork(kind, value));
      // O formulário foi fechado durante a busca.
      if (!input.current) return;
      const [{ duplicate, notes }] = findDuplicates([item], existing);
      onFound(item.ref);
      setFound(["Confira os dados antes de salvar", ...(duplicate ? ["esta obra já está na sua lista"] : []), ...notes].join("; ") + ".");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lookup">
      <label className="field-label" htmlFor="lookup-code">
        Preencher por DOI ou ISBN
      </label>
      <div className="lookup-row">
        <input
          id="lookup-code"
          ref={input}
          value={code}
          placeholder="10.1590/… ou 978-85-…"
          spellCheck={false}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            search();
          }}
        />
        <button type="button" className="btn" disabled={busy || !code.trim()} onClick={search}>
          <Search size={15} strokeWidth={1.6} /> {busy ? "Buscando…" : "Buscar"}
        </button>
      </div>
      <span className="field-hint">
        Ao buscar, só o código sai do seu computador, com o endereço IP, como em qualquer acesso à internet. O DOI vai para o doi.org, a Crossref ou a
        DataCite; o ISBN, para a BrasilAPI e, se ela não achar, para a Open Library.
      </span>
      <div aria-live="polite">
        {error && <p className="lookup-result update-error">{error}</p>}
        {found && <p className="lookup-result">{found}</p>}
      </div>
    </div>
  );
}

function ReferenceForm({ initial, existing, onSave, onCancel }: { initial: Reference; existing: Reference[]; onSave: (r: Reference) => void; onCancel: () => void }) {
  const [r, setR] = useState(initial);
  const isNew = !existing.some((x) => x.id === initial.id);
  const set = (patch: Partial<Reference>) => setR({ ...r, ...patch });
  return (
    <div className="ref-form">
      {isNew && <CodeLookup existing={existing} onFound={(found) => setR({ ...found, id: initial.id })} />}
      <div className="segmented wrap" role="radiogroup" aria-label="Tipo">
        {REF_TYPES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={r.type === t.id} className={r.type === t.id ? "is-active" : ""} onClick={() => set({ type: t.id })}>
            {t.label}
          </button>
        ))}
      </div>
      {r.type === "livre" && (
        <label className="field">
          <span className="field-label">Referência</span>
          <textarea
            rows={3}
            value={r.raw}
            placeholder="SOBRENOME, Nome. **Título**: subtítulo. Local: Editora, ano."
            onChange={(e) => set({ raw: e.target.value })}
          />
          <span className="field-hint">Escreva a referência completa. O trecho entre **asteriscos duplos** sai em negrito.</span>
        </label>
      )}
      {r.type !== "livre" && <PeopleEditor label="Autores" people={r.authors} onChange={(authors) => set({ authors })} />}
      {r.type !== "capitulo" && r.type !== "livre" && (
        <label className="field">
          <span className="field-label">Autor entidade</span>
          <input value={r.corporate} placeholder="Ex.: Instituto Brasileiro de Geografia e Estatística" onChange={(e) => set({ corporate: e.target.value })} />
          <span className="field-hint">Use quando a obra é de uma instituição e não há autores pessoais.</span>
        </label>
      )}
      {r.type === "capitulo" && <PeopleEditor label="Organizadores do livro" people={r.editors} onChange={(editors) => set({ editors })} />}
      <div className="grid-2">
        {FIELDS[r.type].map(([key, label, placeholder]) => (
          <label className={`field${key === "title" || key === "container" || key === "url" || key === "thesisType" ? " span-2" : ""}`} key={key}>
            <span className="field-label">{label}</span>
            <input
              type={key === "accessed" ? "date" : "text"}
              value={r[key]}
              placeholder={placeholder}
              onChange={(e) => set({ [key]: e.target.value } as Partial<Reference>)}
            />
          </label>
        ))}
      </div>
      <div className="ref-preview">
        <span className="field-label">Como vai ficar</span>
        <p>
          <RunsView runs={formatReference(r)} />
        </p>
      </div>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="btn primary" disabled={!(r.type === "livre" ? r.raw : r.title).trim()} onClick={() => onSave(r)}>
          Salvar referência
        </button>
      </div>
    </div>
  );
}

export function ReferencesPanel({ references, cited, onChange, onNotice }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [editing, setEditing] = useState<Reference | null>(null);
  const [importing, setImporting] = useState(false);
  const save = (r: Reference) => {
    const exists = references.some((x) => x.id === r.id);
    onChange(exists ? references.map((x) => (x.id === r.id ? r : x)) : [...references, r]);
    setEditing(null);
  };
  const sorted = sortReferences(disambiguate(references));

  return (
    <div className="panel-scroll">
      <div className="panel">
        <header className="panel-head row">
          <div>
            <h1>Referências</h1>
            <p>Formatadas pela NBR 6023 e listadas em ordem alfabética no fim do trabalho.</p>
          </div>
          {!editing && (
            <div className="head-actions">
              <button type="button" className="btn" onClick={() => setImporting(true)}>
                <Download size={15} strokeWidth={1.6} /> Importar
              </button>
              <button type="button" className="btn" onClick={() => setEditing(emptyReference())}>
                <Plus size={15} strokeWidth={1.6} /> Nova referência
              </button>
            </div>
          )}
        </header>

        {importing && (
          <ImportReferencesDialog
            references={references}
            onImport={(refs) => {
              onChange([...references, ...refs]);
              setImporting(false);
              onNotice(refs.length === 1 ? "1 referência importada." : `${refs.length} referências importadas.`);
            }}
            onClose={() => setImporting(false)}
          />
        )}

        {editing && <ReferenceForm key={editing.id} initial={editing} existing={references} onSave={save} onCancel={() => setEditing(null)} />}

        {sorted.length === 0 && !editing && (
          <div className="empty">
            Nenhuma referência. As obras cadastradas aqui podem ser citadas no texto e entram na lista ao final.
          </div>
        )}

        <ul className="ref-list">
          {sorted.map((r) => (
            <li key={r.id} className="ref-item">
              <p>
                <RunsView runs={formatReference(r)} />
              </p>
              {confirming === r.id ? (
                <div className="ref-actions is-open">
                  <span className="field-hint">{cited.has(r.id) ? "Está citada no texto. Excluir mesmo assim?" : "Excluir?"}</span>
                  <button
                    type="button"
                    className="link-btn danger"
                    onClick={() => {
                      onChange(references.filter((x) => x.id !== r.id));
                      if (editing?.id === r.id) setEditing(null);
                      setConfirming(null);
                    }}
                  >
                    Excluir
                  </button>
                  <button type="button" className="link-btn" onClick={() => setConfirming(null)}>
                    Cancelar
                  </button>
                </div>
              ) : (
                <div className="ref-actions">
                  <button type="button" className="icon-btn" aria-label="Editar" title="Editar" onClick={() => setEditing(references.find((x) => x.id === r.id) ?? r)}>
                    <Pencil size={15} strokeWidth={1.6} />
                  </button>
                  <button type="button" className="icon-btn" aria-label="Excluir" title="Excluir" onClick={() => setConfirming(r.id)}>
                    <Trash2 size={15} strokeWidth={1.6} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
