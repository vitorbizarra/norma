// Nós do editor para notas de rodapé, ilustrações, tabelas e títulos de
// apêndices e anexos.
import { Extension, mergeAttributes, Node } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { Trash2 } from "lucide-react";
import { FIGURE_KINDS, TABLE_KINDS } from "../abnt/illustrations";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    footnote: {
      insertFootnote: (text: string) => ReturnType;
    };
    figure: {
      insertFigure: (attrs: { src: string; natW: number; natH: number }) => ReturnType;
    };
    tableBlock: {
      insertTableBlock: (kind?: string, rows?: number, cols?: number) => ReturnType;
    };
  }
}

/** Atributo guardado como data-* no HTML (para copiar, colar e importar). */
const dataAttr = (name: string, fallback: unknown, parse: (v: string) => unknown = (v) => v) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${name}`);
    return v === null ? fallback : parse(v);
  },
  renderHTML: (attrs: Record<string, unknown>) => ({ [`data-${name}`]: attrs[name] }),
});

// --------------------------------------------------------- Nota de rodapé

/** Abre a edição de uma nota (definido pelo App). */
export const footnoteEvents = { onEdit: (_pos: number) => {} };

function FootnoteView({ node, getPos, selected }: ReactNodeViewProps) {
  return (
    <NodeViewWrapper
      as="span"
      className={`fn-ref${selected ? " is-selected" : ""}`}
      title={`Nota: ${node.attrs.text || "(vazia)"}\nClique duas vezes para editar`}
      onDoubleClick={() => {
        const pos = getPos();
        if (typeof pos === "number") footnoteEvents.onEdit(pos);
      }}
    />
  );
}

export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { text: dataAttr("text", "") };
  },
  parseHTML() {
    return [{ tag: "span[data-footnote]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-footnote": "" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FootnoteView, { as: "span" });
  },
  addCommands() {
    return {
      insertFootnote:
        (text) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { text } }),
    };
  },
});

// ---------------------------------------------------- Partes das legendas

function KindSelect({ value, kinds, onChange }: { value: string; kinds: typeof FIGURE_KINDS; onChange: (v: string) => void }) {
  return (
    <select className="fig-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Tipo">
      {kinds.map((k) => (
        <option key={k.id} value={k.id}>
          {k.label}
        </option>
      ))}
    </select>
  );
}

function Caption({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (v: string) => void }) {
  return (
    <div className="fig-caption" contentEditable={false}>
      <span className="fig-num" />
      <span className="fig-dash">–</span>
      <input className="fig-input" aria-label={placeholder} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Source({ value, align, onChange }: { value: string; align: "left" | "center"; onChange: (v: string) => void }) {
  return (
    <div className={`fig-source align-${align}`} contentEditable={false}>
      <span>Fonte:</span>
      <input
        className="fig-input"
        aria-label="Fonte"
        value={value}
        placeholder={`Elaborada pelo autor (${new Date().getFullYear()}).`}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

// ------------------------------------------------------------- Ilustração

function FigureView({ node, updateAttributes, deleteNode, selected }: ReactNodeViewProps) {
  const a = node.attrs;
  return (
    <NodeViewWrapper className={`fig${selected ? " is-selected" : ""}`} data-kind={a.kind}>
      <div className="fig-tools" contentEditable={false}>
        <KindSelect value={a.kind} kinds={FIGURE_KINDS} onChange={(kind) => updateAttributes({ kind })} />
        <select className="fig-select" value={a.width} onChange={(e) => updateAttributes({ width: Number(e.target.value) })} aria-label="Largura">
          {[...new Set([25, 40, 50, 60, 75, 100, Number(a.width)])].sort((x, y) => x - y).map((w) => (
            <option key={w} value={w}>
              {w}% da largura
            </option>
          ))}
        </select>
        <button type="button" className="icon-btn" title="Remover ilustração" aria-label="Remover ilustração" onClick={deleteNode}>
          <Trash2 size={14} />
        </button>
      </div>
      <Caption value={a.caption} placeholder="Título da ilustração" onChange={(caption) => updateAttributes({ caption })} />
      <div className="fig-image" contentEditable={false} data-drag-handle>
        <img src={a.src} alt={a.caption} style={{ width: `${a.width}%` }} draggable={false} />
      </div>
      <Source value={a.source} align="center" onChange={(source) => updateAttributes({ source })} />
    </NodeViewWrapper>
  );
}

export const Figure = Node.create({
  name: "figure",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: dataAttr("src", ""),
      natW: dataAttr("natw", 0, Number),
      natH: dataAttr("nath", 0, Number),
      width: dataAttr("width", 75, Number),
      kind: dataAttr("kind", "figura"),
      caption: dataAttr("caption", ""),
      source: dataAttr("source", ""),
    };
  },
  parseHTML() {
    return [{ tag: "figure[data-norma-figure]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-norma-figure": "" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FigureView);
  },
  addCommands() {
    return {
      insertFigure:
        ({ src, natW, natH }) =>
        ({ commands }) =>
          commands.insertContent([
            // Imagens pequenas não são ampliadas além do tamanho natural (16 cm ≈ 605 px).
            { type: this.name, attrs: { src, natW, natH, width: natW && natW < 605 ? Math.max(25, Math.round((natW / 605) * 20) * 5) : 75 } },
            { type: "paragraph" },
          ]),
    };
  },
});

// ---------------------------------------------------------- Tabela/quadro

function TableBlockView({ node, updateAttributes, deleteNode }: ReactNodeViewProps) {
  const a = node.attrs;
  return (
    <NodeViewWrapper className="tbl" data-kind={a.kind}>
      <div className="fig-tools" contentEditable={false}>
        <KindSelect value={a.kind} kinds={TABLE_KINDS} onChange={(kind) => updateAttributes({ kind })} />
        <span className="fig-hint">{a.kind === "tabela" ? "dados numéricos, sem bordas laterais" : "dados textuais, com bordas"}</span>
        <button type="button" className="icon-btn" title="Remover" aria-label="Remover tabela" onClick={deleteNode}>
          <Trash2 size={14} />
        </button>
      </div>
      <Caption value={a.caption} placeholder={a.kind === "tabela" ? "Título da tabela" : "Título do quadro"} onChange={(caption) => updateAttributes({ caption })} />
      <NodeViewContent className="tbl-content" />
      <Source value={a.source} align="left" onChange={(source) => updateAttributes({ source })} />
    </NodeViewWrapper>
  );
}

export const TableBlock = Node.create({
  name: "tableBlock",
  group: "block",
  content: "table",
  isolating: true,
  defining: true,

  addAttributes() {
    return {
      kind: dataAttr("kind", "tabela"),
      caption: dataAttr("caption", ""),
      source: dataAttr("source", ""),
    };
  },
  parseHTML() {
    return [{ tag: "div[data-norma-table]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-norma-table": "" }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TableBlockView);
  },
  addCommands() {
    return {
      insertTableBlock:
        (kind = "tabela", rows = 3, cols = 3) =>
        ({ chain, state }) => {
          const cell = (type: string) => ({ type, content: [{ type: "paragraph" }] });
          const row = (type: string) => ({ type: "tableRow", content: Array.from({ length: cols }, () => cell(type)) });
          const from = Math.max(0, state.selection.from - 2);
          return chain()
            .insertContent([
            {
              type: this.name,
              attrs: { kind },
              content: [
                {
                  type: "table",
                  content: [row("tableHeader"), ...Array.from({ length: rows - 1 }, () => row("tableCell"))],
                },
              ],
            },
            { type: "paragraph" },
          ])
            // Leva o cursor para a primeira célula: tableBlock > table > linha > célula > parágrafo.
            .command(({ tr }) => {
              let found = -1;
              tr.doc.nodesBetween(from, tr.doc.content.size, (n, pos) => {
                if (found < 0 && n.type.name === this.name) found = pos;
                return found < 0;
              });
              if (found >= 0) tr.setSelection(TextSelection.create(tr.doc, found + 5));
              return true;
            })
            .run();
        },
    };
  },
});

// ------------------------------------------------- Apêndices e anexos

/** Título de seção primária marcado como apêndice ou anexo (pós-textual). */
export const HeadingPost = Extension.create({
  name: "headingPost",
  addGlobalAttributes() {
    return [
      {
        types: ["heading"],
        attributes: {
          post: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-post"),
            renderHTML: (attrs) => (attrs.post ? { "data-post": attrs.post } : {}),
          },
        },
      },
    ];
  },
});
