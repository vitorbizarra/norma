// Localizar e substituir: busca no texto, nas notas de rodapé, nos títulos e
// nas fontes das ilustrações. Os destaques são decorações, fora do documento.
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface SearchQuery {
  text: string;
  caseSensitive: boolean;
}

type SearchAttr = "text" | "caption" | "source";

/** Lugar na ordem de leitura: posição, campo (título antes da fonte) e início no campo. */
type Order = [pos: number, field: number, start: number];

export type Match =
  | { attr: null; order: Order; from: number; to: number }
  /** Trecho de um atributo: texto da nota, título ou fonte da ilustração em `pos`. */
  | { attr: SearchAttr; order: Order; pos: number; start: number; end: number };

interface SearchState {
  query: SearchQuery;
  matches: Match[];
  index: number;
  deco: DecorationSet;
}

type SearchMeta = { query: SearchQuery } | { index: number } | { after: Order };

const searchKey = new PluginKey<SearchState>("search");

/** Minúsculas sem mudar o comprimento, para as posições continuarem valendo. */
const fold = (s: string) =>
  s
    .split("")
    .map((c) => {
      const low = c.toLowerCase();
      return low.length === 1 ? low : c;
    })
    .join("");

const isBefore = (a: Order, b: Order) => {
  const i = a.findIndex((v, k) => v !== b[k]);
  return i >= 0 && a[i] < b[i];
};

export function findMatches(doc: PMNode, query: SearchQuery): Match[] {
  const out: Match[] = [];
  if (!query.text) return out;
  const norm = query.caseSensitive ? (s: string) => s : fold;
  const needle = norm(query.text);
  const starts = (s: string) => {
    const found: number[] = [];
    const hay = norm(s);
    for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) found.push(i);
    return found;
  };
  const inAttr = (node: PMNode, pos: number, attr: SearchAttr, orderPos = pos) => {
    for (const start of starts(String(node.attrs[attr] ?? "")))
      out.push({ attr, order: [orderPos, attr === "source" ? 1 : 0, start], pos, start, end: start + needle.length });
  };

  const walk = (node: PMNode, pos: number) => {
    const name = node.type.name;
    if (name === "footnote") return inAttr(node, pos, "text");
    if (name === "figure") {
      inAttr(node, pos, "caption");
      return inAttr(node, pos, "source");
    }
    if (name === "tableBlock") inAttr(node, pos, "caption");
    const content = node.type.name === "doc" ? 0 : pos + 1;
    // Trechos vizinhos se juntam: a palavra pode estar metade em negrito.
    let text = "";
    let textPos = 0;
    const flush = () => {
      for (const i of starts(text)) out.push({ attr: null, order: [textPos + i, 0, 0], from: textPos + i, to: textPos + i + needle.length });
      text = "";
    };
    node.forEach((child, offset) => {
      if (child.isText) {
        if (!text) textPos = content + offset;
        text += child.text;
      } else {
        flush();
        walk(child, content + offset);
      }
    });
    flush();
    if (name === "tableBlock") inAttr(node, pos, "source", pos + node.nodeSize - 1);
  };
  walk(doc, 0);
  return out;
}

function decorate(doc: PMNode, matches: Match[], index: number): DecorationSet {
  return DecorationSet.create(
    doc,
    matches.map((m, i) => {
      const current = i === index;
      if (m.attr === null) return Decoration.inline(m.from, m.to, { class: `find-hit${current ? " is-current" : ""}` });
      return Decoration.node(m.pos, m.pos + doc.nodeAt(m.pos)!.nodeSize, {
        class: `find-${m.attr}${current ? ` is-current-${m.attr}` : ""}`,
      });
    }),
  );
}

const EMPTY: SearchState = { query: { text: "", caseSensitive: false }, matches: [], index: -1, deco: DecorationSet.empty };

/** Primeira ocorrência a partir de `order`; depois da última, volta à primeira. */
const indexFrom = (matches: Match[], order: Order) =>
  matches.length ? Math.max(0, matches.findIndex((m) => !isBefore(m.order, order))) : -1;

export const Search = Extension.create({
  name: "search",
  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchKey,
        state: {
          init: () => EMPTY,
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(searchKey) as SearchMeta | undefined;
            if (!meta && !tr.docChanged) return prev;
            const query = meta && "query" in meta ? meta.query : prev.query;
            if (!query.text) return EMPTY;
            const matches = tr.docChanged || query !== prev.query ? findMatches(tr.doc, query) : prev.matches;
            const current = prev.matches[prev.index];
            let index: number;
            if (meta && "index" in meta) index = meta.index;
            else if (meta && "after" in meta) index = indexFrom(matches, meta.after);
            else if (current) index = indexFrom(matches, [tr.mapping.map(current.order[0]), current.order[1], current.order[2]]);
            else index = indexFrom(matches, [state.selection.from, 0, 0]);
            return { query, matches, index, deco: decorate(tr.doc, matches, index) };
          },
        },
        props: { decorations: (state) => searchKey.getState(state)?.deco },
      }),
    ];
  },
});

type Dispatch = (tr: Transaction) => void;

export const searchState = (state: EditorState): SearchState => searchKey.getState(state) ?? EMPTY;

export const setQuery = (state: EditorState, dispatch: Dispatch, query: SearchQuery) =>
  dispatch(state.tr.setMeta(searchKey, { query } satisfies SearchMeta));

/** Vai para a ocorrência seguinte (1) ou anterior (-1), dando a volta no fim. */
export function step(state: EditorState, dispatch: Dispatch, by: 1 | -1) {
  const { matches, index } = searchState(state);
  if (!matches.length) return;
  dispatch(state.tr.setMeta(searchKey, { index: (index + by + matches.length) % matches.length } satisfies SearchMeta));
}

function replaceMatch(tr: Transaction, m: Match, text: string) {
  if (m.attr === null) {
    // O texto novo fica com a formatação do começo do trecho.
    if (text) tr.replaceWith(m.from, m.to, tr.doc.type.schema.text(text, tr.doc.nodeAt(m.from)!.marks));
    else tr.delete(m.from, m.to);
    return;
  }
  const value = String(tr.doc.nodeAt(m.pos)!.attrs[m.attr]);
  tr.setNodeAttribute(m.pos, m.attr, value.slice(0, m.start) + text + value.slice(m.end));
}

export function replaceCurrent(state: EditorState, dispatch: Dispatch, text: string) {
  const { matches, index } = searchState(state);
  const m = matches[index];
  if (!m) return;
  const tr = closeHistory(state.tr);
  replaceMatch(tr, m, text);
  // Continua depois do texto novo, que pode conter o termo buscado.
  const [pos, field, start] = m.order;
  const after: Order = m.attr === null ? [pos + text.length, 0, 0] : [pos, field, start + text.length];
  dispatch(tr.setMeta(searchKey, { after } satisfies SearchMeta));
}

/** Troca todas as ocorrências numa transação só, que um único Ctrl+Z desfaz. */
export function replaceAll(state: EditorState, dispatch: Dispatch, text: string): number {
  const { matches } = searchState(state);
  if (!matches.length) return 0;
  const tr = closeHistory(state.tr);
  // De trás para a frente, para as posições anteriores continuarem valendo.
  for (const m of [...matches].reverse()) replaceMatch(tr, m, text);
  dispatch(tr);
  return matches.length;
}
