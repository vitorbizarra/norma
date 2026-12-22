// Mudanças que um assistente de IA sugere. Nenhuma entra no documento antes de a
// pessoa aceitar. Ficam só na memória: fechar o Norma descarta as que esperam.
import type { Editor, JSONContent } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Mark, Node as PMNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import type { Mapping } from "@tiptap/pm/transform";
import { buildNature } from "../abnt/templates";
import { ANCHORED } from "../editor/extensions";
import type { Meta, NormaDoc, Reference, Sections } from "../types";

/** Alvo de uma referência cruzada nova, que ganha o identificador só ao aceitar. */
export interface Target {
  id: string;
  pos: number;
  type: string;
}

export interface MetaRow {
  key: keyof Meta;
  label: string;
  before: string;
  after: string;
  value: Meta[keyof Meta];
}

export type Change =
  /** `context` é o texto em volta, só para mostrar. */
  | { kind: "text"; find: string; replace: string; context: [string, string] }
  | { kind: "insert"; blocks: JSONContent[]; where: string; pos: number; targets: Target[] }
  | { kind: "meta"; rows: MetaRow[]; sections: (keyof Sections)[] }
  | { kind: "refs"; items: { ref: Reference; notes: string[] }[] };

export type Status = "pending" | "accepted" | "refused" | "stale";

export interface Suggestion {
  id: string;
  doc: string;
  /** Assistente que sugeriu, como em "claude"; vazio se não se sabe. */
  client: string;
  /** Por que mudar, nas palavras do assistente. */
  reason: string;
  change: Change;
  status: Status;
}

/** O documento aberto, como o App o conhece. */
export interface Host {
  doc: () => NormaDoc;
  update: (doc: NormaDoc) => void;
}

export const MAX_PENDING = 50;

/** Trechos iguais a `find` dentro de um parágrafo ou título. */
export function locate(doc: PMNode, find: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Citações, notas e quebras ocupam uma posição cada: os índices do texto valem no documento.
    const text = node.textBetween(0, node.content.size, "", "\ufffc");
    for (let i = text.indexOf(find); i >= 0; i = text.indexOf(find, i + 1)) out.push({ from: pos + 1 + i, to: pos + 1 + i + find.length });
    return false;
  });
  return out;
}

/** Formatação do trecho, ou null se ela muda no meio dele. */
export function uniformMarks(doc: PMNode, from: number, to: number): readonly Mark[] | null {
  let marks: readonly Mark[] | null = null;
  let same = true;
  doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    if (marks && !node.marks.every((m) => m.isInSet(marks!))) same = false;
    if (marks && node.marks.length !== marks.length) same = false;
    marks ??= node.marks;
  });
  return same ? marks : null;
}

const citedIn = (n: JSONContent): string[] => [...(n.type === "citation" ? [String(n.attrs?.refId)] : []), ...(n.content ?? []).flatMap(citedIn)];

/** Troca os alvos provisórios pelos identificadores do documento e tira o rótulo, que é só para mostrar. */
const replaceTargets = (n: JSONContent, ids: Map<string, string>): JSONContent => ({
  ...n,
  ...(n.type === "crossref" ? { attrs: { target: ids.get(n.attrs?.target) ?? n.attrs?.target } } : {}),
  ...(n.content ? { content: n.content.map((c) => replaceTargets(c, ids)) } : {}),
});

const STALE = "O texto mudou depois da sugestão, então ela foi descartada.";

export class Suggestions {
  private list: Suggestion[] = [];
  private listeners = new Set<() => void>();
  private count = 0;
  private editor: Editor | null = null;
  private docId = "";
  private detach = () => {};
  /** O corpo de cada documento quando o editor dele fechou: as posições valem se ele voltar igual. */
  private left = new Map<string, string>();

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  get = () => this.list;
  private set(list: Suggestion[]) {
    this.list = list;
    this.listeners.forEach((l) => l());
  }

  of = (doc: string) => this.list.filter((s) => s.doc === doc);
  pending = (doc: string) => this.list.filter((s) => s.doc === doc && s.status === "pending");
  /** Referências que ainda esperam: uma inserção pode citá-las. */
  waitingRefs = (doc: string) => this.pending(doc).flatMap((s) => (s.change.kind === "refs" ? s.change.items.map((i) => i.ref) : []));

  /** Acompanha o editor aberto, para o ponto de cada inserção seguir o texto enquanto a pessoa escreve. */
  attach(docId: string, editor: Editor | null) {
    this.detach();
    this.detach = () => {};
    this.editor = editor;
    this.docId = editor ? docId : "";
    if (!editor) return;
    let doc = editor.state.doc;
    const before = this.left.get(docId);
    if (before !== undefined && before !== JSON.stringify(doc.toJSON())) {
      this.set(this.list.map((s) => (s.doc === docId && s.status === "pending" && s.change.kind === "insert" ? { ...s, status: "stale" } : s)));
    }
    const follow = ({ transaction }: { transaction: { docChanged: boolean; doc: PMNode; mapping: Mapping } }) => {
      if (!transaction.docChanged) return;
      doc = transaction.doc;
      this.move(docId, transaction.mapping);
    };
    editor.on("transaction", follow);
    this.detach = () => {
      editor.off("transaction", follow);
      this.left.set(docId, JSON.stringify(doc.toJSON()));
    };
  }

  private move(docId: string, mapping: Mapping) {
    // Um bloco trocado por outro no mesmo lugar, como ao mudar a legenda, continua onde estava.
    const map = (pos: number) => {
      const r = mapping.mapResult(pos, 1);
      return r.deletedAcross ? null : r.deletedAfter ? mapping.map(pos, -1) : r.pos;
    };
    let changed = false;
    const list = this.list.map((s) => {
      if (s.doc !== docId || s.status !== "pending" || s.change.kind !== "insert") return s;
      const pos = map(s.change.pos);
      const targets = s.change.targets.map((t) => ({ ...t, pos: map(t.pos) }));
      if (pos === s.change.pos && targets.every((t, i) => t.pos === (s.change as { targets: Target[] }).targets[i].pos)) return s;
      changed = true;
      if (pos === null || targets.some((t) => t.pos === null)) return { ...s, status: "stale" as const };
      return { ...s, change: { ...s.change, pos, targets: targets as Target[] } };
    });
    if (changed) this.set(list);
  }

  /** O editor do documento, que precisa estar aberto na tela. */
  open(docId: string): Editor {
    if (!this.editor || this.docId !== docId) throw new Error("Este documento não está aberto na tela do Norma. Peça à pessoa para abri-lo, porque ela precisa ver o que muda.");
    return this.editor;
  }

  add(doc: string, client: string, reason: string, change: Change): Suggestion {
    if (this.pending(doc).length >= MAX_PENDING) throw new Error(`Já há ${MAX_PENDING} sugestões esperando. Peça à pessoa para revisar antes de enviar mais.`);
    const s: Suggestion = { id: `m${++this.count}`, doc, client, reason, change, status: "pending" };
    // As já decididas servem só para o assistente consultar: as mais antigas saem.
    const decided = this.list.filter((x) => x.status !== "pending").slice(-200);
    this.set([...this.list.filter((x) => x.status === "pending" || decided.includes(x)), s]);
    return s;
  }

  private mark(id: string, status: Status) {
    this.set(this.list.map((s) => (s.id === id ? { ...s, status } : s)));
  }

  refuse = (id: string) => this.mark(id, "refused");
  forget = (doc: string) => this.set(this.list.filter((s) => s.doc !== doc));

  /** Aplica a sugestão. Devolve o motivo, se ela não pôde entrar. */
  accept(id: string, host: Host): string {
    const s = this.list.find((x) => x.id === id);
    if (!s || s.status !== "pending") return "";
    const refs = s.change.kind === "insert" ? s.change.blocks.flatMap(citedIn).filter((r) => !host.doc().references.some((x) => x.id === r)) : [];
    if (refs.some((r) => this.waitingRefs(s.doc).some((x) => x.id === r))) return "Este texto cita uma referência que também foi sugerida. Aceite a referência primeiro.";
    const done = refs.length === 0 && this.apply(s, host);
    this.mark(id, done ? "accepted" : "stale");
    return done ? "" : STALE;
  }

  private apply({ change: c, doc: docId }: Suggestion, host: Host): boolean {
    if (c.kind === "refs") {
      const doc = host.doc();
      host.update({ ...doc, references: [...doc.references, ...c.items.map((i) => i.ref)] });
      return true;
    }
    if (c.kind === "meta") {
      const doc = host.doc();
      if (c.rows.some((r) => show(doc.meta[r.key]) !== r.before)) return false;
      const meta = { ...doc.meta, ...Object.fromEntries(c.rows.map((r) => [r.key, r.value])) } as Meta;
      if (!meta.natureEdited) meta.nature = buildNature(doc.template, meta);
      host.update({ ...doc, meta, sections: { ...doc.sections, ...Object.fromEntries(c.sections.map((k) => [k, true])) } });
      return true;
    }
    const editor = this.open(docId);
    const { state } = editor;
    // Cada sugestão é um passo próprio do desfazer.
    const tr = closeHistory(state.tr);
    if (c.kind === "text") {
      const [hit, other] = locate(state.doc, c.find);
      const marks = hit && !other ? uniformMarks(state.doc, hit.from, hit.to) : null;
      if (!marks) return false;
      if (c.replace) tr.replaceWith(hit.from, hit.to, state.schema.text(c.replace, marks));
      else tr.delete(hit.from, hit.to);
      tr.setSelection(TextSelection.create(tr.doc, hit.from + c.replace.length));
    } else {
      if (c.pos > state.doc.content.size || state.doc.resolve(c.pos).depth !== 0) return false;
      const ids = new Map<string, string>();
      for (const t of c.targets) {
        const node = state.doc.nodeAt(t.pos);
        if (node?.type.name !== t.type || !ANCHORED.includes(t.type)) return false;
        const anchor = tr.doc.nodeAt(t.pos)!.attrs.anchor as string | null;
        if (anchor) ids.set(t.id, anchor);
        else tr.setNodeAttribute(t.pos, "anchor", t.id);
      }
      const nodes = c.blocks.map((b) => state.schema.nodeFromJSON(replaceTargets(b, ids)));
      tr.insert(c.pos, nodes);
      tr.setSelection(TextSelection.near(tr.doc.resolve(c.pos + 1)));
    }
    editor.view.dispatch(tr.scrollIntoView());
    return true;
  }

  /** Leva o cursor ao lugar da mudança. Devolve `false` se ele não existe mais. */
  reveal(s: Suggestion): boolean {
    if (s.change.kind !== "text" && s.change.kind !== "insert") return false;
    const editor = this.open(s.doc);
    const { doc, tr } = editor.state;
    const hit = s.change.kind === "text" ? locate(doc, s.change.find)[0] : { from: s.change.pos, to: s.change.pos };
    if (!hit || hit.to > doc.content.size) return false;
    const selection = s.change.kind === "text" ? TextSelection.create(doc, hit.from, hit.to) : TextSelection.near(doc.resolve(hit.from), -1);
    editor.view.dispatch(tr.setSelection(selection).scrollIntoView());
    editor.view.focus();
    return true;
  }
}

/** Um dado do trabalho como texto, para mostrar e comparar. */
export function show(value: Meta[keyof Meta]): string {
  if (Array.isArray(value)) return value.map((v) => ("term" in v ? `${v.term}: ${v.meaning}` : `${v.name}, ${v.institution}`)).join("\n");
  return typeof value === "string" ? value : "";
}
