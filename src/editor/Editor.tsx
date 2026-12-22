import type { JSONContent } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor as TEditor } from "@tiptap/react";
import {
  Bold,
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  FileDown,
  Image,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Rows2,
  Search as SearchIcon,
  Columns2,
  Sheet,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Underline,
  Undo2,
  SquareAsterisk,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { FindBar, type FindRequest } from "../components/FindBar";
import type { Settings } from "../types";
import { documentExtensions } from "./schema";
import { Search } from "./search";

const STYLES = [
  { id: "p", label: "Texto" },
  { id: "h1", label: "1 SEÇÃO PRIMÁRIA" },
  { id: "h2", label: "1.1 SEÇÃO SECUNDÁRIA" },
  { id: "h3", label: "1.1.1 Seção terciária" },
  { id: "h4", label: "1.1.1.1 Seção quaternária" },
  { id: "h5", label: "1.1.1.1.1 Seção quinária" },
  { id: "quote", label: "Citação longa" },
  { id: "apendice", label: "APÊNDICE A – título" },
  { id: "anexo", label: "ANEXO A – título" },
];

interface Props {
  /** Outra aba está aberta: o editor continua montado, sem aparecer. */
  hidden: boolean;
  content: JSONContent;
  settings: Settings;
  zoom: number;
  article: boolean;
  onChange: (body: JSONContent) => void;
  onEditor: (editor: TEditor | null) => void;
  onInsertCitation: () => void;
  onInsertFootnote: () => void;
  onError: (message: string) => void;
  /** Barra de localizar e substituir; null quando fechada. */
  find: FindRequest | null;
  onFind: () => void;
  onFindClose: () => void;
}

export function Editor({ hidden, content, settings, zoom, article, onChange, onEditor, onInsertCitation, onInsertFootnote, onError, find, onFind, onFindClose }: Props) {
  const editor = useEditor({
    extensions: [
      ...documentExtensions(),
      Search,
      Placeholder.configure({
        placeholder: ({ node }) => (node.type.name === "heading" ? "Título da seção" : ""),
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
    <div className="editor-area" style={hidden ? { display: "none" } : undefined}>
      <Toolbar editor={editor} onInsertCitation={onInsertCitation} onInsertFootnote={onInsertFootnote} onError={onError} onFind={onFind} />
      {find && <FindBar editor={editor} request={find} onClose={onFindClose} />}
      <div className="sheet-scroll">
        <div
          className={`sheet font-${settings.font}${article ? " is-article" : ""}`}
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

/** Lê a imagem como data URL e mede o tamanho natural. */
function readImage(file: File): Promise<{ src: string; natW: number; natH: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.onload = () => {
      const src = String(reader.result);
      const img = new window.Image();
      img.onload = () => resolve({ src, natW: img.naturalWidth, natH: img.naturalHeight });
      img.onerror = () => reject(new Error("Formato de imagem não suportado."));
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function Toolbar({
  editor,
  onInsertCitation,
  onInsertFootnote,
  onError,
  onFind,
}: {
  editor: TEditor;
  onInsertCitation: () => void;
  onInsertFootnote: () => void;
  onError: (message: string) => void;
  onFind: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const level = [1, 2, 3, 4, 5].find((l) => e.isActive("heading", { level: l }));
      const post = e.getAttributes("heading").post as string | null;
      return {
        style: e.isActive("blockquote") ? "quote" : level ? (level === 1 && post ? post : `h${level}`) : "p",
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        sup: e.isActive("superscript"),
        sub: e.isActive("subscript"),
        bullet: e.isActive("bulletList"),
        ordered: e.isActive("orderedList"),
        inTable: e.isActive("table"),
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
      };
    },
  });

  const setStyle = (id: string) => {
    const c = editor.chain().focus();
    if (id === "quote") {
      if (!editor.isActive("blockquote")) c.setParagraph().setBlockquote().run();
      return;
    }
    if (editor.isActive("blockquote")) c.unsetBlockquote();
    // Dentro de uma lista não cabe título: o item sai da lista antes.
    if (id !== "p") for (let d = editor.state.selection.$from.depth; d > 0; d--) if (editor.state.selection.$from.node(d).type.name === "listItem") c.liftListItem("listItem");
    if (id === "p") c.setParagraph().run();
    else if (id === "apendice" || id === "anexo") c.setNode("heading", { level: 1, post: id }).run();
    else c.setNode("heading", { level: Number(id.slice(1)), post: null }).run();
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
      {btn(false, onInsertFootnote, "Inserir nota de rodapé (Ctrl+Alt+F)", <SquareAsterisk {...ic} />)}
      {btn(false, () => fileInput.current?.click(), "Inserir figura", <Image {...ic} />, s.inTable)}
      {btn(false, () => editor.chain().focus().insertTableBlock("tabela").run(), "Inserir tabela ou quadro", <Sheet {...ic} />, s.inTable)}
      {btn(false, () => editor.chain().focus().insertPageBreak().run(), "Quebra de página (Ctrl+Enter)", <FileDown {...ic} />, s.inTable)}
      {s.inTable && (
        <>
          <span className="tool-sep" />
          {btn(false, () => editor.chain().focus().addRowAfter().run(), "Adicionar linha", <BetweenHorizontalEnd {...ic} />)}
          {btn(false, () => editor.chain().focus().addColumnAfter().run(), "Adicionar coluna", <BetweenVerticalEnd {...ic} />)}
          {btn(false, () => editor.chain().focus().deleteRow().run(), "Excluir linha", <Rows2 {...ic} />)}
          {btn(false, () => editor.chain().focus().deleteColumn().run(), "Excluir coluna", <Columns2 {...ic} />)}
        </>
      )}
      <span className="tool-spacer" />
      {btn(false, onFind, "Localizar e substituir (Ctrl+F)", <SearchIcon {...ic} />)}
      {btn(false, () => editor.chain().focus().undo().run(), "Desfazer (Ctrl+Z)", <Undo2 {...ic} />, !s.canUndo)}
      {btn(false, () => editor.chain().focus().redo().run(), "Refazer (Ctrl+Shift+Z)", <Redo2 {...ic} />, !s.canRedo)}
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/svg+xml,image/webp"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            editor.chain().focus().insertFigure(await readImage(file)).run();
          } catch (err) {
            onError(String(err instanceof Error ? err.message : err));
          }
        }}
      />
    </div>
  );
}
