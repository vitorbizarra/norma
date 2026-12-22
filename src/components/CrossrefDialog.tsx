import type { Editor } from "@tiptap/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { numberItems, type Numbered } from "../abnt/numbering";
import { ANCHORED } from "../editor/extensions";
import { Dialog } from "./Dialog";

interface Props {
  editor: Editor;
  /** Identificador do alvo atual, ao editar uma referência. */
  target?: string;
  /** Recebe a posição do alvo no documento. */
  onSubmit: (pos: number) => void;
  onRemove?: () => void;
  onClose: () => void;
}

const GROUPS: [string, Numbered["type"][]][] = [
  ["Tudo", ["section", "post", "figure", "table"]],
  ["Seções", ["section", "post"]],
  ["Figuras", ["figure"]],
  ["Tabelas", ["table"]],
];

/** Escolha da seção, ilustração ou tabela que a referência cruzada cita. */
export function CrossrefDialog({ editor, target, onSubmit, onRemove, onClose }: Props) {
  const items = useMemo(() => {
    // As duas listas seguem a ordem do texto e têm os mesmos blocos.
    const at: { pos: number; title: string }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (ANCHORED.includes(node.type.name)) at.push({ pos, title: node.type.name === "heading" ? node.textContent : String(node.attrs.caption ?? "") });
    });
    return numberItems(editor.getJSON()).flatMap((n, i) => (n.label && at[i] ? [{ ...n, ...at[i] }] : []));
  }, [editor]);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(0);
  const [pos, setPos] = useState<number | null>(items.find((i) => target && i.anchor === target)?.pos ?? null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => search.current?.focus(), []);

  const wanted = query.trim().toLocaleLowerCase("pt-BR");
  const shown = items.filter((i) => GROUPS[group][1].includes(i.type) && `${i.label} ${i.title}`.toLocaleLowerCase("pt-BR").includes(wanted));
  // A escolha é sempre um item visível; sem nenhuma, vale o primeiro.
  const selected = shown.find((i) => i.pos === pos) ?? (wanted || pos === null ? shown[0] : undefined);

  return (
    <Dialog
      label="Referência cruzada"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === "Enter" && selected && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          onSubmit(selected.pos);
        } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && e.target === search.current && shown.length) {
          e.preventDefault();
          const next = shown.findIndex((i) => i === selected) + (e.key === "ArrowDown" ? 1 : -1);
          setPos(shown[Math.min(shown.length - 1, Math.max(0, next))].pos);
        }
      }}
    >
      <h2>{onRemove ? "Editar referência cruzada" : "Citar seção, figura ou tabela"}</h2>
      {items.length === 0 ? (
        <p className="muted">Ainda não há seções, figuras nem tabelas no texto.</p>
      ) : (
        <>
          <input ref={search} className="search" aria-label="Buscar item" placeholder="Buscar por número ou título" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="segmented crossref-groups" role="radiogroup" aria-label="Mostrar">
            {GROUPS.map(([name], i) => (
              <button key={name} type="button" role="radio" aria-checked={group === i} className={group === i ? "is-active" : ""} onClick={() => setGroup(i)}>
                {name}
              </button>
            ))}
          </div>
          <ul className="pick-list" role="listbox" aria-label="Itens do texto">
            {shown.map((i) => (
              <li key={i.pos}>
                <button
                  type="button"
                  role="option"
                  ref={i === selected ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                  aria-selected={i === selected}
                  className={i === selected ? "is-active" : ""}
                  onClick={() => setPos(i.pos)}
                  onDoubleClick={() => onSubmit(i.pos)}
                >
                  <strong>{i.label}</strong> {i.title || <span className="muted">sem título</span>}
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="muted crossref-none">Nada encontrado.</li>}
          </ul>
          <p className="field-hint">
            O número acompanha o item quando o texto muda. Nas seções entra só o número: escreva “seção” antes, se quiser.
          </p>
        </>
      )}
      <div className="form-actions">
        {onRemove && (
          <button type="button" className="btn danger-text" onClick={onRemove}>
            Remover referência
          </button>
        )}
        <span className="tool-spacer" />
        <button type="button" className="btn" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn primary" disabled={!selected} onClick={() => selected && onSubmit(selected.pos)}>
          {onRemove ? "Salvar" : "Inserir"}
        </button>
      </div>
    </Dialog>
  );
}
