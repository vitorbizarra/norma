import { useEditorState, type Editor } from "@tiptap/react";
import { ArrowDown, ArrowUp, CaseSensitive, Replace, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { replaceAll, replaceCurrent, searchState, setQuery, step, type Match } from "../editor/search";

export interface FindRequest {
  replace: boolean;
  /** Muda a cada atalho, para a barra já aberta receber o foco de novo. */
  seq: number;
}

interface Props {
  editor: Editor;
  request: FindRequest;
  onClose: () => void;
}

const PLACES = { text: "Nota de rodapé", caption: "Título da ilustração", source: "Fonte" };

/** Onde está a ocorrência que não aparece no corpo do texto, com o trecho em volta. */
function placeOf(editor: Editor, m: Match | undefined): string {
  if (!m?.attr) return "";
  const value = String(editor.state.doc.nodeAt(m.pos)?.attrs[m.attr] ?? "");
  const from = Math.max(0, m.start - 24);
  const to = Math.min(value.length, m.end + 24);
  return `${PLACES[m.attr]}: ${from > 0 ? "…" : ""}${value.slice(from, to)}${to < value.length ? "…" : ""}`;
}

/** Barra de localizar e substituir, sobre o texto e sem bloqueá-lo. */
export function FindBar({ editor, request, onClose }: Props) {
  const [text, setText] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [replacing, setReplacing] = useState(request.replace);
  const [done, setDone] = useState("");
  const input = useRef<HTMLInputElement>(null);
  /** Logo após uma troca, o Ctrl+Z desfaz a troca, e não o que foi digitado no campo. */
  const undoesText = useRef(false);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { matches, index } = searchState(e.state);
      return { count: matches.length, index, place: placeOf(e, matches[index]) };
    },
  });

  useEffect(() => {
    if (request.replace) setReplacing(true);
    // Com texto selecionado, a busca já começa por ele.
    if (editor.view.dom.contains(document.activeElement)) {
      const { from, to } = editor.state.selection;
      const selected = editor.state.doc.textBetween(from, to, "\n");
      if (selected && selected.length <= 100 && !selected.includes("\n")) setText(selected);
    }
    input.current?.focus();
    // Espera o texto selecionado entrar no campo.
    requestAnimationFrame(() => input.current?.select());
  }, [editor, request]);

  const reveal = () =>
    requestAnimationFrame(() =>
      editor.view.dom
        .querySelector(".is-current, .is-current-text, .is-current-caption > * > .fig-caption, .is-current-source > * > .fig-source")
        ?.scrollIntoView({ block: "center" }),
    );

  useEffect(() => {
    setQuery(editor.state, editor.view.dispatch, { text, caseSensitive });
    if (text) reveal();
  }, [editor, text, caseSensitive]);
  useEffect(
    () => () => {
      if (!editor.isDestroyed) setQuery(editor.state, editor.view.dispatch, { text: "", caseSensitive: false });
    },
    [editor],
  );

  const go = (by: 1 | -1) => {
    setDone("");
    step(editor.state, editor.view.dispatch, by);
    reveal();
  };
  const replaceOne = () => {
    if (!s.count) return;
    setDone("");
    replaceCurrent(editor.state, editor.view.dispatch, replacement);
    undoesText.current = true;
    reveal();
  };
  const replaceEvery = () => {
    const n = replaceAll(editor.state, editor.view.dispatch, replacement);
    if (!n) return;
    setDone(n === 1 ? "1 substituição" : `${n} substituições`);
    undoesText.current = true;
    // O botão fica desativado sem ocorrências, e o foco se perderia.
    input.current?.focus();
  };
  /** Fecha com a ocorrência atual selecionada no texto. */
  const close = () => {
    const { matches, index } = searchState(editor.state);
    const m = matches[index];
    const c = editor.chain();
    if (m?.attr === null) c.setTextSelection({ from: m.from, to: m.to });
    else if (m && editor.state.doc.nodeAt(m.pos)?.isAtom) c.setNodeSelection(m.pos);
    c.focus().run();
    onClose();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    } else if (mod && !e.altKey && (key === "z" || key === "y") && (undoesText.current || !(e.target instanceof HTMLInputElement))) {
      e.preventDefault();
      setDone("");
      if (key === "y" || e.shiftKey) editor.commands.redo();
      else editor.commands.undo();
    }
  };

  const status = !text ? "" : done || (s.count ? `${s.index + 1} de ${s.count}` : "Nenhum resultado");
  const ic = { size: 15, strokeWidth: 1.7 };

  return (
    <div className="find-bar" role="search" aria-label="Localizar e substituir" onKeyDown={onKeyDown}>
      <div className="find-row">
        <input
          ref={input}
          className="find-input"
          value={text}
          placeholder="Localizar"
          aria-label="Localizar"
          spellCheck={false}
          onChange={(e) => {
            undoesText.current = false;
            setDone("");
            setText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            go(e.shiftKey ? -1 : 1);
          }}
        />
        <button
          type="button"
          className={`tool${caseSensitive ? " is-active" : ""}`}
          aria-pressed={caseSensitive}
          title="Diferenciar maiúsculas de minúsculas"
          aria-label="Diferenciar maiúsculas de minúsculas"
          onClick={() => setCaseSensitive((v) => !v)}
        >
          <CaseSensitive size={17} strokeWidth={1.7} />
        </button>
        <button type="button" className="tool" title="Anterior (Shift+Enter)" aria-label="Anterior" disabled={!s.count} onClick={() => go(-1)}>
          <ArrowUp {...ic} />
        </button>
        <button type="button" className="tool" title="Próximo (Enter)" aria-label="Próximo" disabled={!s.count} onClick={() => go(1)}>
          <ArrowDown {...ic} />
        </button>
        <button
          type="button"
          className={`tool${replacing ? " is-active" : ""}`}
          aria-expanded={replacing}
          title="Substituir (Ctrl+H)"
          aria-label="Mostrar a substituição"
          onClick={() => setReplacing((v) => !v)}
        >
          <Replace {...ic} />
        </button>
        <span className="find-status" role="status">
          {status}
        </span>
        <span className="tool-spacer" />
        <button type="button" className="tool" title="Fechar (Esc)" aria-label="Fechar" onClick={close}>
          <X {...ic} />
        </button>
      </div>
      {replacing && (
        <div className="find-row">
          <input
            className="find-input"
            value={replacement}
            placeholder="Substituir por"
            aria-label="Substituir por"
            onChange={(e) => {
              undoesText.current = false;
              setReplacement(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              replaceOne();
            }}
          />
          <button type="button" className="btn" disabled={!s.count} onClick={replaceOne}>
            Substituir
          </button>
          <button type="button" className="btn" disabled={!s.count} onClick={replaceEvery}>
            Substituir tudo
          </button>
        </div>
      )}
      {s.place && !done && <p className="find-place">{s.place}</p>}
    </div>
  );
}
