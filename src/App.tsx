import type { JSONContent } from "@tiptap/core";
import type { Editor as TEditor } from "@tiptap/react";
import { ChevronDown, Minus, PanelLeftOpen, Plus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteDocument, exportDocx, exportPdf, listDocuments, loadDocument, saveDocument } from "./api";
import { newDocument } from "./abnt/templates";
import { CitationDialog, type CitationValue } from "./components/CitationDialog";
import { Sidebar } from "./components/Sidebar";
import { TemplatePicker } from "./components/TemplatePicker";
import { docStore } from "./docStore";
import { Editor } from "./editor/Editor";
import { citationEvents } from "./editor/extensions";
import { toExportModel } from "./export/model";
import { DataPanel } from "./panels/DataPanel";
import { PreviewPanel } from "./panels/PreviewPanel";
import { ReferencesPanel } from "./panels/ReferencesPanel";
import type { DocSummary, NormaDoc, TemplateId } from "./types";

type View = "write" | "data" | "refs" | "preview";
type Theme = "light" | "dark";

const VIEWS: [View, string][] = [
  ["write", "Escrever"],
  ["data", "Dados do trabalho"],
  ["refs", "Referências"],
  ["preview", "Visualizar"],
];

const initialTheme = (): Theme =>
  (localStorage.getItem("norma.theme") as Theme | null) ??
  (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

type CitationState = { pos: number | null; initial?: CitationValue } | null;

export default function App() {
  const [docs, setDocs] = useState<DocSummary[]>([]);
  const [doc, setDoc] = useState<NormaDoc | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>("write");
  const [sidebarOpen, setSidebarOpen] = useState(localStorage.getItem("norma.sidebar") !== "closed");
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [picking, setPicking] = useState(false);
  const [citation, setCitation] = useState<CitationState>(null);
  const [zoom, setZoom] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [editor, setEditor] = useState<TEditor | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const pending = useRef<NormaDoc | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("norma.theme", theme);
  }, [theme]);
  useEffect(() => localStorage.setItem("norma.sidebar", sidebarOpen ? "open" : "closed"), [sidebarOpen]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    docStore.set({ references: doc?.references ?? [], settings: doc?.settings ?? null });
  }, [doc?.references, doc?.settings]);

  const flush = useCallback(() => {
    clearTimeout(saveTimer.current);
    const d = pending.current;
    pending.current = null;
    if (d) saveDocument(d).catch((e) => setToast({ text: `Não foi possível salvar: ${e}`, error: true }));
  }, []);

  useEffect(() => {
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, [flush]);

  const open = useCallback(
    async (id: string) => {
      flush();
      try {
        setDoc(await loadDocument(id));
        localStorage.setItem("norma.last", id);
      } catch (e) {
        setToast({ text: `Não foi possível abrir: ${e}`, error: true });
      }
    },
    [flush],
  );

  useEffect(() => {
    listDocuments()
      .then(async (list) => {
        setDocs(list);
        const last = localStorage.getItem("norma.last");
        const target = list.find((d) => d.id === last) ?? list[0];
        if (target) await open(target.id);
      })
      .catch((e) => setToast({ text: String(e), error: true }))
      .finally(() => setLoaded(true));
  }, [open]);

  /** Toda alteração passa por aqui: atualiza a tela e salva logo em seguida. */
  const update = useCallback(
    (next: NormaDoc) => {
      const d = { ...next, updatedAt: Date.now() };
      setDoc(d);
      setDocs((list) => {
        const s: DocSummary = { id: d.id, title: d.meta.title, template: d.template, updatedAt: d.updatedAt };
        return [s, ...list.filter((x) => x.id !== d.id)];
      });
      pending.current = d;
      clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(flush, 600);
    },
    [flush],
  );

  const docRef = useRef(doc);
  docRef.current = doc;
  const onBodyChange = useCallback(
    (body: JSONContent) => docRef.current && update({ ...docRef.current, body }),
    [update],
  );

  const create = async (template: TemplateId) => {
    flush();
    const d = newDocument(template);
    await saveDocument(d);
    setDocs((list) => [{ id: d.id, title: "", template, updatedAt: d.updatedAt }, ...list]);
    setDoc(d);
    localStorage.setItem("norma.last", d.id);
    setPicking(false);
    setView("data");
  };

  const remove = async (id: string) => {
    if (doc?.id === id) {
      pending.current = null;
      setDoc(null);
    }
    await deleteDocument(id);
    setDocs((list) => list.filter((d) => d.id !== id));
  };

  // Citações: inserir na seleção ou editar uma existente (duplo clique).
  const openCitation = useCallback(() => {
    setView("write");
    setCitation({ pos: null });
  }, []);
  useEffect(() => {
    citationEvents.onEdit = (pos) => {
      const node = editor?.state.doc.nodeAt(pos);
      if (node?.type.name === "citation")
        setCitation({ pos, initial: node.attrs as CitationValue });
    };
  }, [editor]);
  const submitCitation = (v: CitationValue) => {
    if (!editor || !citation) return;
    if (citation.pos === null) editor.chain().focus().insertCitation(v).run();
    else editor.chain().focus().setNodeSelection(citation.pos).updateAttributes("citation", v).run();
    setCitation(null);
  };
  const removeCitation = () => {
    if (editor && citation?.pos != null)
      editor.chain().focus().setNodeSelection(citation.pos).deleteSelection().run();
    setCitation(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === "\\") {
        e.preventDefault();
        setSidebarOpen((o) => !o);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "c" && doc) {
        e.preventDefault();
        openCitation();
      } else if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        setZoom((z) => Math.min(2, +(z + 0.1).toFixed(1)));
      } else if (mod && e.key === "-") {
        e.preventDefault();
        setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(1)));
      } else if (mod && e.key === "0") {
        setZoom(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc, openCitation]);

  const model = useMemo(() => (doc && view === "preview" ? toExportModel(doc) : null), [doc, view]);

  const runExport = async (kind: "pdf" | "docx") => {
    if (!doc) return;
    setExportOpen(false);
    flush();
    try {
      const m = toExportModel(doc);
      const path = kind === "pdf" ? await exportPdf(m) : await exportDocx(m.meta.title, await (await import("./export/docx")).buildDocx(m));
      if (path)
        setToast({
          text:
            kind === "docx"
              ? `DOCX salvo. Ao abrir no Word, confirme a atualização dos campos para gerar o sumário.`
              : `PDF salvo em ${path}`,
        });
    } catch (e) {
      setToast({ text: String(e), error: true });
    }
  };

  return (
    <div className={`app${sidebarOpen ? "" : " sidebar-closed"}`}>
      <Sidebar
        open={sidebarOpen}
        docs={docs}
        currentId={doc?.id ?? null}
        theme={theme}
        onToggle={() => setSidebarOpen(false)}
        onOpen={open}
        onNew={() => setPicking(true)}
        onDelete={remove}
        onTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      />

      <main className="main">
        <header className="topbar">
          {!sidebarOpen && (
            <button type="button" className="icon-btn" onClick={() => setSidebarOpen(true)} title="Mostrar menu (Ctrl+\)" aria-label="Mostrar menu">
              <PanelLeftOpen size={17} strokeWidth={1.7} />
            </button>
          )}
          {doc && (
            <>
              <span className="doc-name" title={doc.meta.title}>
                {doc.meta.title.trim() || "Sem título"}
              </span>
              <nav className="tabs" role="tablist">
                {VIEWS.map(([v, label]) => (
                  <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? "is-active" : ""} onClick={() => setView(v)}>
                    {label}
                  </button>
                ))}
              </nav>
              <span className="tool-spacer" />
              {(view === "write" || view === "preview") && (
                <div className="zoom" aria-label="Zoom">
                  <button type="button" className="icon-btn" aria-label="Diminuir zoom" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(1)))}>
                    <Minus size={14} />
                  </button>
                  <button type="button" className="zoom-value" onClick={() => setZoom(1)} title="Tamanho real">
                    {Math.round(zoom * 100)}%
                  </button>
                  <button type="button" className="icon-btn" aria-label="Aumentar zoom" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(1)))}>
                    <Plus size={14} />
                  </button>
                </div>
              )}
              <div className="menu-wrap">
                <button type="button" className="btn primary" onClick={() => setExportOpen((o) => !o)} aria-expanded={exportOpen}>
                  Exportar <ChevronDown size={14} />
                </button>
                {exportOpen && (
                  <>
                    <div className="menu-catch" onClick={() => setExportOpen(false)} />
                    <div className="menu" role="menu">
                      <button type="button" role="menuitem" onClick={() => runExport("pdf")}>
                        <strong>PDF</strong>
                        <span>Pronto para entregar, idêntico à prévia</span>
                      </button>
                      <button type="button" role="menuitem" onClick={() => runExport("docx")}>
                        <strong>Word (DOCX)</strong>
                        <span>Para revisar ou continuar no Word</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </header>

        {!loaded ? null : !doc ? (
          <div className="panel-scroll">
            <div className="welcome">
              <h1>Comece um trabalho</h1>
              <p>Escolha um modelo. Margens, fontes, espaçamentos, numeração e sumário já seguem a ABNT.</p>
              <TemplatePicker onPick={create} />
            </div>
          </div>
        ) : view === "write" ? (
          <Editor
            key={doc.id}
            content={doc.body}
            settings={doc.settings}
            zoom={zoom}
            onChange={onBodyChange}
            onEditor={setEditor}
            onInsertCitation={openCitation}
          />
        ) : view === "data" ? (
          <DataPanel doc={doc} onChange={update} />
        ) : view === "refs" ? (
          <ReferencesPanel references={doc.references} onChange={(references) => update({ ...doc, references })} />
        ) : (
          model && <PreviewPanel model={model} zoom={zoom} />
        )}
      </main>

      {picking && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setPicking(false)}>
          <div className="modal wide" role="dialog" aria-modal="true" aria-label="Novo documento" onKeyDown={(e) => e.key === "Escape" && setPicking(false)}>
            <div className="modal-head">
              <h2>Novo documento</h2>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => setPicking(false)}>
                <X size={16} />
              </button>
            </div>
            <TemplatePicker onPick={create} />
          </div>
        </div>
      )}

      {citation && doc && (
        <CitationDialog
          references={doc.references}
          settings={doc.settings}
          initial={citation.initial}
          onSubmit={submitCitation}
          onRemove={citation.pos !== null ? removeCitation : undefined}
          onClose={() => setCitation(null)}
          onGoToReferences={() => {
            setCitation(null);
            setView("refs");
          }}
        />
      )}

      {toast && (
        <div className={`toast${toast.error ? " is-error" : ""}`} role="status" onClick={() => setToast(null)}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
