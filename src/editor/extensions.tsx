import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { formatCitation, type CitationMode } from "../abnt/references";
import { useDocStore } from "../docStore";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    citation: {
      insertCitation: (attrs: { refId: string; mode: CitationMode; page: string }) => ReturnType;
    };
    pageBreak: {
      insertPageBreak: () => ReturnType;
    };
  }
}

/** Abre a edição de uma citação já inserida (definido pelo App). */
export const citationEvents = { onEdit: (_pos: number) => {} };

function CitationView({ node, getPos, selected }: ReactNodeViewProps) {
  const { references, settings } = useDocStore();
  const ref = references.find((r) => r.id === node.attrs.refId);
  const text = formatCitation(ref, node.attrs.mode, node.attrs.page, settings?.citationStyle ?? "2023");
  return (
    <NodeViewWrapper
      as="span"
      className={`citation${selected ? " is-selected" : ""}${ref ? "" : " is-missing"}`}
      title="Citação: clique duas vezes para editar"
      onDoubleClick={() => {
        const pos = getPos();
        if (typeof pos === "number") citationEvents.onEdit(pos);
      }}
    >
      {text}
    </NodeViewWrapper>
  );
}

/** Citação autor-data ligada a uma referência: o texto acompanha a referência. */
export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      refId: { default: "" },
      mode: { default: "paren" },
      page: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-citation]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-citation": "" })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CitationView, { as: "span" });
  },

  addCommands() {
    return {
      insertCitation:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },
});

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: "div[data-page-break]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-page-break": "", class: "page-break" })];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ chain }) =>
          chain().insertContent([{ type: this.name }, { type: "paragraph" }]).run(),
    };
  },

  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.insertPageBreak() };
  },
});
