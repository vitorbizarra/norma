import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState, type Editor as TEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { Placeholder } from "@tiptap/extensions";
import {
  Bold,
  FileDown,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Underline,
  Undo2,
} from "lucide-react";
import { useEffect } from "react";
import type { Settings } from "../types";
import { Citation, PageBreak } from "./extensions";

const STYLES = [
  { id: "p", label: "Texto" },
  { id: "h1", label: "1 SEÇÃO PRIMÁRIA" },
  { id: "h2", label: "1.1 SEÇÃO SECUNDÁRIA" },
  { id: "h3", label: "1.1.1 Seção terciária" },
  { id: "h4", label: "1.1.1.1 Seção quaternária" },
  { id: "h5", label: "1.1.1.1.1 Seção quinária" },
  { id: "quote", label: "Citação longa" },
];

interface Props {
  content: JSONContent;
  settings: Settings;
  zoom: number;
  onChange: (body: JSONContent) => void;
  onEditor: (editor: TEditor | null) => void;
  onInsertCitation: () => void;
}

export function Editor({ content, settings, zoom, onChange, onEditor, onInsertCitation }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5] },
        code: false,
        codeBlock: false,
        strike: false,
        link: false,
        horizontalRule: false,
      }),
      Superscript,
      Subscript,
      Citation,
      PageBreak,
      Placeholder.configure({
        placeholder: ({ node }) => (node.type.name === "heading" ? "Título da seção" : "Comece a escrever…"),
      }),
    ],
    content,
    editorProps: { attributes: { spellcheck: "true", lang: "pt-BR" } },
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
  });

  useEffect(() => {
    onEditor(editor);
    return () => onEditor(null);
  }, [editor, onEditor]);

  return (
    <div className="editor-area">
      <Toolbar editor={editor} onInsertCitation={onInsertCitation} />
      <div className="sheet-scroll">
        <div
          className={`sheet font-${settings.font}`}
          style={
            {
              zoom,
              "--body-size": `${settings.size}pt`,
              "--small-size": `${settings.small}pt`,
              "--indent": `${settings.indent}cm`,
            } as React.CSSProperties
          }
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}

function Toolbar({ editor, onInsertCitation }: { editor: TEditor; onInsertCitation: () => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: e.isActive("blockquote")
        ? "quote"
        : ([1, 2, 3, 4, 5].map((l) => (e.isActive("heading", { level: l }) ? `h${l}` : "")).find(Boolean) ?? "p"),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      sup: e.isActive("superscript"),
      sub: e.isActive("subscript"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const setStyle = (id: string) => {
    const c = editor.chain().focus();
    if (id === "quote") {
      if (!editor.isActive("blockquote")) c.setParagraph().setBlockquote().run();
      return;
    }
    if (editor.isActive("blockquote")) c.unsetBlockquote();
    if (id === "p") c.setParagraph().run();
    else c.setHeading({ level: Number(id.slice(1)) as 1 | 2 | 3 | 4 | 5 }).run();
  };

  const btn = (active: boolean, onClick: () => void, title: string, icon: React.ReactNode, disabled = false) => (
    <button
      type="button"
      className={`tool${active ? " is-active" : ""}`}
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </button>
  );
  const ic = { size: 16, strokeWidth: 1.8 };

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatação">
      <select className="style-select" value={s.style} onChange={(e) => setStyle(e.target.value)} aria-label="Estilo">
        {STYLES.map((st) => (
          <option key={st.id} value={st.id}>
            {st.label}
          </option>
        ))}
      </select>
      <span className="tool-sep" />
      {btn(s.bold, () => editor.chain().focus().toggleBold().run(), "Negrito (Ctrl+B)", <Bold {...ic} />)}
      {btn(s.italic, () => editor.chain().focus().toggleItalic().run(), "Itálico (Ctrl+I)", <Italic {...ic} />)}
      {btn(s.underline, () => editor.chain().focus().toggleUnderline().run(), "Sublinhado (Ctrl+U)", <Underline {...ic} />)}
      {btn(s.sup, () => editor.chain().focus().toggleSuperscript().run(), "Sobrescrito", <SupIcon {...ic} />)}
      {btn(s.sub, () => editor.chain().focus().toggleSubscript().run(), "Subscrito", <SubIcon {...ic} />)}
      <span className="tool-sep" />
      {btn(s.bullet, () => editor.chain().focus().toggleBulletList().run(), "Lista", <List {...ic} />)}
      {btn(s.ordered, () => editor.chain().focus().toggleOrderedList().run(), "Lista numerada", <ListOrdered {...ic} />)}
      <span className="tool-sep" />
      {btn(false, onInsertCitation, "Inserir citação (Ctrl+Shift+C)", <Quote {...ic} />)}
      {btn(false, () => editor.chain().focus().insertPageBreak().run(), "Quebra de página (Ctrl+Enter)", <FileDown {...ic} />)}
      <span className="tool-spacer" />
      {btn(false, () => editor.chain().focus().undo().run(), "Desfazer (Ctrl+Z)", <Undo2 {...ic} />, !s.canUndo)}
      {btn(false, () => editor.chain().focus().redo().run(), "Refazer (Ctrl+Shift+Z)", <Redo2 {...ic} />, !s.canRedo)}
    </div>
  );
}
