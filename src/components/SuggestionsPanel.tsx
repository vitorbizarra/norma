import type { JSONContent } from "@tiptap/core";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import { kindById } from "../abnt/illustrations";
import { MISSING_TARGET } from "../abnt/numbering";
import { formatCitation, formatReference } from "../abnt/references";
import { clientOf } from "../mcp/clients";
import type { Suggestion } from "../mcp/suggestions";
import { SECTION_NAMES } from "../mcp/write";
import type { NormaDoc, Reference } from "../types";

interface Props {
  /** As que esperam, da mais antiga para a mais nova. */
  suggestions: Suggestion[];
  doc: NormaDoc;
  busy: boolean;
  onAccept: (ids: string[]) => void;
  onRefuse: (id: string) => void;
  onReveal: (s: Suggestion) => void;
  onClose: () => void;
}

export const clientName = (s: Suggestion) => (s.client && clientOf(s.client).id !== "other" ? clientOf(s.client).name : "Assistente de IA");

const TITLES = { text: "Trocar um trecho", insert: "Inserir conteúdo", meta: "Mudar dados do trabalho", refs: "Acrescentar referências" };

/** Revisão das mudanças que um assistente sugeriu, uma por vez. */
export function SuggestionsPanel({ suggestions, doc, busy, onAccept, onRefuse, onReveal, onClose }: Props) {
  const [id, setId] = useState(suggestions[0]?.id);
  const [at, setAt] = useState(0);
  // Depois de decidir uma, mostra a que ficou no lugar dela.
  const found = suggestions.findIndex((s) => s.id === id);
  const index = found >= 0 ? found : Math.min(at, suggestions.length - 1);
  const s = suggestions[index];
  useEffect(() => {
    setId(s?.id);
    setAt(index);
  }, [s?.id, index]);
  if (!s) return null;
  const c = s.change;
  const go = (by: number) => setId(suggestions[index + by].id);
  const waiting = suggestions.flatMap((x) => (x.change.kind === "refs" ? x.change.items.map((i) => i.ref) : []));

  return (
    <aside className="suggest" aria-label="Sugestões do assistente">
      <div className="suggest-head">
        <h2>Sugestões</h2>
        {suggestions.length > 1 && (
          <span className="suggest-nav">
            <button type="button" className="icon-btn" aria-label="Sugestão anterior" disabled={index === 0} onClick={() => go(-1)}>
              <ChevronLeft size={15} />
            </button>
            <span aria-live="polite">
              {index + 1} de {suggestions.length}
            </span>
            <button type="button" className="icon-btn" aria-label="Próxima sugestão" disabled={index === suggestions.length - 1} onClick={() => go(1)}>
              <ChevronRight size={15} />
            </button>
          </span>
        )}
        <button type="button" className="icon-btn" aria-label="Fechar as sugestões" title="Fechar; elas continuam esperando" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div className="suggest-body" tabIndex={0} role="group" aria-label={`Sugestão: ${TITLES[c.kind]}`}>
        <p className="suggest-from">{clientName(s)}</p>
        <h3>{TITLES[c.kind]}</h3>
        {s.reason && <p className="muted">{s.reason}</p>}
        {c.kind === "text" && (
          <p className="suggest-text">
            {clip(c.context[0], true)}
            <Difference before={c.find} after={c.replace} />
            {clip(c.context[1], false)}
          </p>
        )}
        {c.kind === "insert" && (
          <>
            <p className="field-hint">{c.where}</p>
            <div className="suggest-text">
              {c.blocks.map((b, i) => (
                <Block key={i} node={b} doc={doc} waiting={waiting} />
              ))}
            </div>
          </>
        )}
        {c.kind === "meta" && (
          <>
            {c.rows.map((r) => (
              <div key={r.key} className="suggest-row">
                <span className="field-hint">{r.label}</span>
                <p className="suggest-text">
                  <Difference before={r.before} after={r.after} />
                </p>
              </div>
            ))}
            {c.sections.length > 0 && <p className="field-hint">Também passa a mostrar no trabalho: {c.sections.map((k) => SECTION_NAMES[k]).join(", ")}.</p>}
          </>
        )}
        {c.kind === "refs" && (
          <>
            <ul className="suggest-refs">
              {c.items.map(({ ref, notes }) => (
                <li key={ref.id}>
                  {formatReference(ref).map((r, i) => (r.b ? <strong key={i}>{r.s}</strong> : r.i ? <em key={i}>{r.s}</em> : r.s))}
                  {notes.length > 0 && <span className="import-note">Confira: {notes.join("; ")}</span>}
                </li>
              ))}
            </ul>
            <p className="field-hint">Assistentes de IA podem inventar obras. Confirme que cada uma existe.</p>
          </>
        )}
        {(c.kind === "text" || c.kind === "insert") && (
          <button type="button" className="btn" onClick={() => onReveal(s)}>
            Ver no texto
          </button>
        )}
      </div>

      <div className="suggest-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => onRefuse(s.id)}>
          Recusar
        </button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => onAccept([s.id])}>
          Aceitar
        </button>
        {suggestions.length > 1 && (
          <button type="button" className="btn" disabled={busy} onClick={() => onAccept(suggestions.map((x) => x.id))}>
            Aceitar todas ({suggestions.length})
          </button>
        )}
      </div>
    </aside>
  );
}

/** Só o fim (ou o começo) do texto em volta. */
function clip(text: string, end: boolean): string {
  if (text.length <= 120) return text;
  return end ? `…${text.slice(-120).replace(/^\S*\s/, "")}` : `${text.slice(0, 120).replace(/\s\S*$/, "")}…`;
}

/** Destaca só as palavras que mudam entre os dois textos. */
function Difference({ before, after }: { before: string; after: string }) {
  const [a, b] = [before.split(/(\s+)/), after.split(/(\s+)/)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [old, fresh] = [a.slice(start, a.length - end).join(""), b.slice(start, b.length - end).join("")];
  return (
    <>
      {a.slice(0, start).join("")}
      {old && (
        <del>
          <span className="sr-only">Sai: </span>
          {old}
        </del>
      )}
      {old && fresh && " "}
      {fresh && (
        <ins>
          <span className="sr-only">Entra: </span>
          {fresh}
        </ins>
      )}
      {a.slice(a.length - end).join("")}
    </>
  );
}

/** Um bloco sugerido, em leitura. */
function Block({ node: n, doc, waiting }: { node: JSONContent; doc: NormaDoc; waiting: Reference[] }) {
  const all = (nodes?: JSONContent[]) => nodes?.map((c, i) => <Block key={i} node={c} doc={doc} waiting={waiting} />);
  switch (n.type) {
    case "text": {
      const marks = (n.marks ?? []).map((m) => m.type);
      const text = marks.includes("italic") ? <em>{n.text}</em> : n.text;
      return marks.includes("bold") ? <strong>{text}</strong> : <>{text}</>;
    }
    case "citation": {
      const ref = [...doc.references, ...waiting].find((r) => r.id === n.attrs?.refId);
      return <>{formatCitation(ref, n.attrs?.mode, n.attrs?.page, doc.settings.citationStyle)}</>;
    }
    case "crossref":
      return <>{n.attrs?.label || MISSING_TARGET}</>;
    case "footnote":
      return <span className="muted"> [nota: {n.attrs?.text}]</span>;
    case "heading":
      return <p className="suggest-heading">{all(n.content)}</p>;
    case "blockquote":
      return <blockquote>{all(n.content)}</blockquote>;
    case "bulletList":
      return <ul>{all(n.content)}</ul>;
    case "orderedList":
      return <ol start={n.attrs?.start}>{all(n.content)}</ol>;
    case "listItem":
      return <li>{all(n.content)}</li>;
    case "tableBlock":
      return (
        <>
          <p className="field-hint">
            {kindById(n.attrs?.kind).label}: {n.attrs?.caption || "sem título"}
          </p>
          {all(n.content)}
          <p className="field-hint">Fonte: {n.attrs?.source || "não informada"}</p>
        </>
      );
    case "table":
      return (
        <div className="suggest-table">
          <table>
            <tbody>{all(n.content)}</tbody>
          </table>
        </div>
      );
    case "tableRow":
      return <tr>{all(n.content)}</tr>;
    case "tableHeader":
      return <th>{all(n.content)}</th>;
    case "tableCell":
      return <td>{all(n.content)}</td>;
    default:
      return <p>{all(n.content)}</p>;
  }
}
