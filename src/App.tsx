import type { JSONContent } from "@tiptap/core";
import type { Editor as TEditor } from "@tiptap/react";
import { Archive, BookMarked, ClipboardList, Download, Eye, FileText, FileType, FolderOpen, History, MessageSquareText, Minus, PanelLeftOpen, PenLine, Plus, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { appVersion, deleteDocument, exportBackup, exportDocx, exportPdf, inTauri, listDocuments, loadDocument, onAppClose, saveDocument, saveVersion } from "./api";
import { anchorLabels, numberItems } from "./abnt/numbering";
import { disambiguate } from "./abnt/references";
import { isArticle, newDocument, normalizeDoc } from "./abnt/templates";
import { NewerBackupError, parseBackup, serializeBackup } from "./backup";
import { CitationDialog, type CitationValue } from "./components/CitationDialog";
import { CrossrefDialog } from "./components/CrossrefDialog";
import { clientName, SuggestionsPanel } from "./components/SuggestionsPanel";
import { HistoryDialog } from "./components/HistoryDialog";
import { Dialog } from "./components/Dialog";
import type { FindRequest } from "./components/FindBar";
import { NewerFileDialog } from "./components/NewerFileDialog";
import { NoteDialog } from "./components/NoteDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { Sidebar } from "./components/Sidebar";
import { TemplatePicker } from "./components/TemplatePicker";
import { docStore } from "./docStore";
import { Editor } from "./editor/Editor";
import { citationEvents, crossrefEvents } from "./editor/extensions";
import { footnoteEvents } from "./editor/nodes";
import { toExportModel } from "./export/model";
import { DataPanel } from "./panels/DataPanel";
import { PreviewPanel } from "./panels/PreviewPanel";
import { UpdateDialog } from "./components/UpdateDialog";
import { ReferencesPanel } from "./panels/ReferencesPanel";
import { useAssistants } from "./mcp/useAssistants";
import { useTheme } from "./theme";
import { useUpdates } from "./updates";
import { useZoom } from "./zoom";
import type { DocSummary, NormaDoc, TemplateId } from "./types";

type View = "write" | "data" | "refs" | "preview";

const VIEWS: [View, string, LucideIcon][] = [
  ["write", "Escrever", PenLine],
  ["data", "Dados do trabalho", ClipboardList],
  ["refs", "Referências", BookMarked],
  ["preview", "Visualizar", Eye],
];

/** Ids das referências citadas no texto. */
function citedRefs(node: JSONContent, out = new Set<string>()): Set<string> {
  if (node.type === "citation" && node.attrs?.refId) out.add(node.attrs.refId);
  node.content?.forEach((c) => citedRefs(c, out));
  return out;
}

/** Intervalo entre as versões automáticas, durante a edição. */
const VERSION_EVERY = 10 * 60 * 1000;

type CitationState = { pos: number | null; initial?: CitationValue } | null;
type CrossrefState = { pos: number | null; target?: string } | null;
type NoteState = { pos: number | null; text: string } | null;

export default function App() {
  const [docs, setDocs] = useState<DocSummary[]>([]);
  const [doc, setDoc] = useState<NormaDoc | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>("write");
  const [sidebarOpen, setSidebarOpen] = useState(localStorage.getItem("norma.sidebar") !== "closed");
  const [theme, setTheme] = useTheme();
  const [picking, setPicking] = useState(false);
  const [citation, setCitation] = useState<CitationState>(null);
  const [crossref, setCrossref] = useState<CrossrefState>(null);
  const [note, setNote] = useState<NoteState>(null);
  const [find, setFind] = useState<FindRequest | null>(null);
  const [importing, setImporting] = useState(false);
  /** Versão do Norma que criou o backup recusado por ser mais novo. */
  const [newerFile, setNewerFile] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [editor, setEditor] = useState<TEditor | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const pending = useRef<NormaDoc | null>(null);
  /** Último salvamento, talvez ainda em curso. */
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  /** Quando cada documento ganhou a última versão no histórico, nesta sessão. */
  const lastVersion = useRef(new Map<string, number>());
  /** Muda ao restaurar uma versão, para o editor e os formulários recomeçarem com ela. */
  const [restored, setRestored] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const docRef = useRef(doc);
  docRef.current = doc;

  useEffect(() => localStorage.setItem("norma.sidebar", sidebarOpen ? "open" : "closed"), [sidebarOpen]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // O texto muda a cada tecla, mas os números raramente: a chave evita redesenhar as referências cruzadas à toa.
  const labelsKey = useMemo(() => JSON.stringify(doc ? anchorLabels(numberItems(doc.body)) : {}), [doc?.body]);
  const labels = useMemo<Record<string, string>>(() => JSON.parse(labelsKey), [labelsKey]);
  const references = useMemo(() => disambiguate(doc?.references ?? []), [doc?.references]);
  useEffect(() => {
    docStore.set({ references, settings: doc?.settings ?? null, labels });
  }, [references, doc?.settings, labels]);

  /** Salva o que falta e espera o salvamento em curso; devolve se tudo foi gravado. */
  const flush = useCallback(() => {
    clearTimeout(saveTimer.current);
    const d = pending.current;
    pending.current = null;
    if (d)
      saving.current = saveDocument(d).then(
        () => true,
        (e) => {
          setToast({ text: `Não foi possível salvar: ${e}`, error: true });
          // A alteração continua pendente, para a próxima tentativa.
          if (docRef.current?.id === d.id) pending.current ??= d;
          return false;
        },
      );
    return saving.current;
  }, []);

  const updates = useUpdates(flush);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const assistants = useAssistants(
    {
      documents: () => docs,
      load: async (id) => {
        if (docRef.current?.id === id) return docRef.current;
        // O documento que acabou de sair da tela pode ainda estar sendo salvo.
        await flush();
        return normalizeDoc(await loadDocument(id));
      },
    },
    loaded,
  );
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [noticeClosed, setNoticeClosed] = useState(false);

  useEffect(() => {
    const onUnload = () => void flush();
    window.addEventListener("beforeunload", onUnload);
    // Fechar a janela espera o último salvamento terminar.
    const off = onAppClose(flush);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      off();
    };
  }, [flush]);

  const open = useCallback(
    async (id: string) => {
      if (docRef.current?.id === id) return;
      flush();
      try {
        setDoc(normalizeDoc(await loadDocument(id)));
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
      // O histórico guarda o documento como estava antes desta alteração.
      const before = docRef.current;
      if (before?.id === next.id && Date.now() - (lastVersion.current.get(next.id) ?? 0) >= VERSION_EVERY) {
        lastVersion.current.set(next.id, Date.now());
        saveVersion(before).catch((e) => setToast({ text: `Não foi possível guardar a versão no histórico: ${e}`, error: true }));
      }
      const d = { ...next, updatedAt: Date.now() };
      // Já vale para a próxima alteração, mesmo antes de a tela redesenhar.
      docRef.current = d;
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

  const onBodyChange = useCallback(
    (body: JSONContent) => docRef.current && update({ ...docRef.current, body }),
    [update],
  );

  const create = async (template: TemplateId) => {
    flush();
    const d = newDocument(template);
    try {
      await saveDocument(d);
    } catch (e) {
      return setToast({ text: `Não foi possível criar o documento: ${e}`, error: true });
    }
    // O modelo em branco não precisa de versão: a primeira vem depois de alguns minutos.
    lastVersion.current.set(d.id, Date.now());
    setDocs((list) => [{ id: d.id, title: "", template, updatedAt: d.updatedAt }, ...list]);
    setDoc(d);
    localStorage.setItem("norma.last", d.id);
    setPicking(false);
    setView("data");
  };

  const keepVersion = async (name: string) => {
    if (!doc) return;
    await saveVersion(doc, name);
    lastVersion.current.set(doc.id, Date.now());
  };
  /** Troca o conteúdo pelo da versão. O estado atual vai antes para o histórico; se falhar, nada muda. */
  const restoreVersion = async (old: NormaDoc) => {
    if (!doc) return;
    await keepVersion("");
    update({ ...old, id: doc.id, createdAt: doc.createdAt });
    setRestored((n) => n + 1);
    setFind(null);
    setHistoryOpen(false);
    setToast({ text: "Versão restaurada. A anterior está no histórico." });
  };

  // Sugestões de um assistente: só entram no documento quando a pessoa aceita.
  const { suggestions } = assistants;
  const allSuggestions = useSyncExternalStore(suggestions.subscribe, suggestions.get);
  const waiting = useMemo(() => allSuggestions.filter((s) => s.doc === doc?.id && s.status === "pending"), [allSuggestions, doc?.id]);
  const [reviewing, setReviewing] = useState(true);
  const [deciding, setDeciding] = useState(false);
  /** O histórico já guardou o documento como estava antes da leva atual de sugestões. */
  const batchSaved = useRef(false);
  const onEditor = useCallback(
    (e: TEditor | null) => {
      setEditor(e);
      suggestions.attach(docRef.current?.id ?? "", e);
    },
    [suggestions],
  );
  useEffect(() => {
    if (waiting.length) return;
    batchSaved.current = false;
    // A próxima leva volta a abrir o painel.
    setReviewing(true);
  }, [waiting.length]);
  useEffect(() => {
    batchSaved.current = false;
  }, [doc?.id]);

  const acceptSuggestions = async (ids: string[]) => {
    if (!doc || deciding) return;
    const { id } = doc;
    setDeciding(true);
    try {
      if (!batchSaved.current) {
        await keepVersion("");
        batchSaved.current = true;
      }
      // Enquanto o histórico gravava, a pessoa pode ter aberto outro documento.
      if (docRef.current?.id !== id) return;
      const host = { doc: () => docRef.current!, update };
      const problems = ids.map((s) => suggestions.accept(s, host)).filter(Boolean);
      const done = ids.length - problems.length;
      if (problems.length === 1 && !done) setToast({ text: problems[0], error: true });
      else if (problems.length) setToast({ text: `${done} de ${ids.length} sugestões aceitas. ${[...new Set(problems)].join(" ")}`, error: true });
    } catch (e) {
      setToast({ text: `Não foi possível aceitar: ${e instanceof Error ? e.message : e}`, error: true });
    } finally {
      setDeciding(false);
    }
  };

  const remove = async (id: string) => {
    if (pending.current?.id === id) pending.current = null;
    try {
      await deleteDocument(id);
    } catch (e) {
      return setToast({ text: `Não foi possível excluir: ${e}`, error: true });
    }
    suggestions.forget(id);
    if (docRef.current?.id === id) setDoc(null);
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

  // Notas de rodapé: inserir na seleção ou editar uma existente (duplo clique).
  const openNote = useCallback(() => {
    setView("write");
    setNote({ pos: null, text: "" });
  }, []);
  useEffect(() => {
    footnoteEvents.onEdit = (pos) => {
      const node = editor?.state.doc.nodeAt(pos);
      if (node?.type.name === "footnote") setNote({ pos, text: node.attrs.text });
    };
  }, [editor]);
  const submitNote = (text: string) => {
    if (!editor || !note) return;
    if (note.pos === null) editor.chain().focus().insertFootnote(text).run();
    else editor.chain().focus().setNodeSelection(note.pos).updateAttributes("footnote", { text }).run();
    setNote(null);
  };
  const removeNote = () => {
    if (editor && note?.pos != null) editor.chain().focus().setNodeSelection(note.pos).deleteSelection().run();
    setNote(null);
  };

  // Referências cruzadas: inserir na seleção ou editar uma existente (duplo clique).
  const openCrossref = useCallback(() => {
    setView("write");
    setCrossref({ pos: null });
  }, []);
  useEffect(() => {
    crossrefEvents.onEdit = (pos) => {
      const node = editor?.state.doc.nodeAt(pos);
      if (node?.type.name === "crossref") setCrossref({ pos, target: node.attrs.target });
    };
  }, [editor]);
  const submitCrossref = (target: number) => {
    if (!editor || !crossref) return;
    const chain = editor.chain().focus();
    if (crossref.pos !== null) chain.setNodeSelection(crossref.pos);
    chain.insertCrossref(target).run();
    setCrossref(null);
  };
  const removeCrossref = () => {
    if (editor && crossref?.pos != null) editor.chain().focus().setNodeSelection(crossref.pos).deleteSelection().run();
    setCrossref(null);
  };

  const openFind = useCallback((replace: boolean) => {
    setView("write");
    setFind((f) => ({ replace, seq: (f?.seq ?? 0) + 1 }));
  }, []);
  // A busca é do documento aberto: ao trocar, ela fecha.
  useEffect(() => setFind(null), [doc?.id]);

  // Abrir um .docx ou um backup .norma: vira sempre um documento novo do Norma.
  const importFile = async (file: File) => {
    flush();
    setImporting(true);
    try {
      const backup = /\.norma$/i.test(file.name);
      const { doc: d, notes } = backup
        ? { doc: parseBackup(await file.text()), notes: [] }
        : await (await import("./import/docx")).importDocx(await file.arrayBuffer(), file.name);
      await saveDocument(d);
      setDocs((list) => [{ id: d.id, title: d.meta.title, template: d.template, updatedAt: d.updatedAt }, ...list]);
      setDoc(d);
      localStorage.setItem("norma.last", d.id);
      setPicking(false);
      setView("write");
      setToast({ text: [backup ? "Backup aberto como um documento novo." : "Documento importado.", ...notes].join(" ") });
    } catch (e) {
      if (e instanceof NewerBackupError) {
        setPicking(false);
        return setNewerFile(e.app);
      }
      setToast({ text: `Não foi possível abrir o arquivo: ${e instanceof Error ? e.message : e}`, error: true });
    } finally {
      setImporting(false);
    }
  };

  const dialogOpen = picking || !!citation || !!crossref || !!note || historyOpen || settingsOpen || updatesOpen || newerFile !== null;
  const zoomView = doc && (view === "write" || view === "preview") ? view : null;
  const { zoom, step: stepZoom, reset: resetZoom } = useZoom(dialogOpen ? null : zoomView);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      // Com um diálogo aberto, só o Esc vale.
      if (picking && e.key === "Escape") return setPicking(false);
      if (exportOpen && e.key === "Escape") return setExportOpen(false);
      // As abas também abrem diálogos próprios, como o de importar referências.
      if (dialogOpen || document.querySelector('[aria-modal="true"]')) return;
      if (mod && e.key === "\\") {
        e.preventDefault();
        setSidebarOpen((o) => !o);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "c" && doc) {
        e.preventDefault();
        openCitation();
      } else if (mod && e.altKey && e.key.toLowerCase() === "f" && doc) {
        e.preventDefault();
        openNote();
      } else if (mod && !e.altKey && !e.shiftKey && ["f", "h"].includes(e.key.toLowerCase())) {
        // Sem documento, a tecla também não abre a busca do navegador.
        e.preventDefault();
        if (doc) openFind(e.key.toLowerCase() === "h");
      } else if (mod && e.key.toLowerCase() === "o" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        fileInput.current?.click();
      } else if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        stepZoom(1);
      } else if (mod && e.key === "-") {
        e.preventDefault();
        stepZoom(-1);
      } else if (mod && e.key === "0") {
        e.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc, openCitation, openNote, openFind, picking, exportOpen, dialogOpen, stepZoom, resetZoom]);

  const model = useMemo(() => (doc && view === "preview" ? toExportModel(doc) : null), [doc, view]);

  const runExport = async (kind: "pdf" | "docx" | "norma") => {
    if (!doc) return;
    setExportOpen(false);
    flush();
    try {
      if (kind === "norma") {
        const path = await exportBackup(doc.meta.title, serializeBackup(doc, await appVersion()));
        if (path) setToast({ text: `Backup salvo em ${path}` });
        return;
      }
      const m = toExportModel(doc);
      const path = kind === "pdf" ? await exportPdf(m) : await exportDocx(m.meta.title, await (await import("./export/docx")).buildDocx(m));
      if (path)
        setToast({
          text:
            kind === "docx"
              ? `DOCX salvo. Ao abrir no Word, confirme a atualização dos campos: ela preenche o sumário, as listas e os números das legendas.`
              : `PDF salvo em ${path}`,
        });
    } catch (e) {
      setToast({ text: e instanceof Error ? e.message : String(e), error: true });
    }
  };

  return (
    <div className={`app${sidebarOpen ? "" : " sidebar-closed"}`}>
      <Sidebar
        open={sidebarOpen}
        docs={docs}
        currentId={doc?.id ?? null}
        onToggle={() => setSidebarOpen(false)}
        onOpen={open}
        onNew={() => setPicking(true)}
        onImport={() => fileInput.current?.click()}
        onDelete={remove}
        version={updates.version}
        newVersion={updates.found?.version}
        onUpdates={() => setUpdatesOpen(true)}
        assistantsOn={inTauri && assistants.on}
        onSettings={() => setSettingsOpen(true)}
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
              <nav className="tabs" role="tablist">
                {VIEWS.map(([v, label, Icon]) => (
                  <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? "is-active" : ""} onClick={() => setView(v)}>
                    <Icon size={15} strokeWidth={1.6} /> {label}
                  </button>
                ))}
              </nav>
              <span className="tool-spacer" />
              {zoomView && (
                <div className="zoom" aria-label="Zoom">
                  <button type="button" className="icon-btn" aria-label="Diminuir zoom" onClick={() => stepZoom(-1)}>
                    <Minus size={14} />
                  </button>
                  <button type="button" className="zoom-value" onClick={resetZoom} title="Voltar a 100%">
                    {Math.round(zoom[zoomView] * 100)}%
                  </button>
                  <button type="button" className="icon-btn" aria-label="Aumentar zoom" onClick={() => stepZoom(1)}>
                    <Plus size={14} />
                  </button>
                </div>
              )}
              {waiting.length > 0 && !reviewing && (
                <button type="button" className="btn" title="Revisar as sugestões" onClick={() => setReviewing(true)}>
                  <MessageSquareText size={15} strokeWidth={1.6} aria-label="Sugestões" />
                  <span>
                    {waiting.length}
                    <span className="suggest-word">{waiting.length === 1 ? " sugestão" : " sugestões"}</span>
                  </span>
                </button>
              )}
              {inTauri && (
                <button type="button" className="icon-btn" title="Histórico de versões" aria-label="Histórico de versões" onClick={() => setHistoryOpen(true)}>
                  <History size={16} strokeWidth={1.7} />
                </button>
              )}
              <div className="menu-wrap">
                <button type="button" className="btn" onClick={() => setExportOpen((o) => !o)} aria-expanded={exportOpen}>
                  <Download size={15} strokeWidth={1.6} /> Exportar
                </button>
                {exportOpen && (
                  <>
                    <div className="menu-catch" onClick={() => setExportOpen(false)} />
                    <div className="menu" role="menu">
                      <button type="button" role="menuitem" onClick={() => runExport("pdf")}>
                        <FileText size={16} strokeWidth={1.6} />
                        <span className="menu-text">
                          <strong>PDF</strong>
                          <span>Igual à prévia</span>
                        </span>
                      </button>
                      <button type="button" role="menuitem" onClick={() => runExport("docx")}>
                        <FileType size={16} strokeWidth={1.6} />
                        <span className="menu-text">
                          <strong>Word (.docx)</strong>
                          <span>Para continuar no Word</span>
                        </span>
                      </button>
                      <button type="button" role="menuitem" onClick={() => runExport("norma")}>
                        <Archive size={16} strokeWidth={1.6} />
                        <span className="menu-text">
                          <strong>Backup (.norma)</strong>
                          <span>Para guardar ou abrir em outro Norma</span>
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </header>

        {/* O editor fica montado nas outras abas, para não perder o cursor nem o desfazer. */}
        {loaded && doc && (
          <Editor
            key={`${doc.id}:${restored}`}
            hidden={view !== "write"}
            content={doc.body}
            settings={doc.settings}
            zoom={zoom.write}
            article={isArticle(doc)}
            onChange={onBodyChange}
            onEditor={onEditor}
            onInsertCitation={openCitation}
            onInsertFootnote={openNote}
            onInsertCrossref={openCrossref}
            onError={(text) => setToast({ text, error: true })}
            find={find}
            onFind={() => openFind(false)}
            onFindClose={() => setFind(null)}
          />
        )}
        {!loaded ? null : !doc ? (
          <div className="panel-scroll">
            <div className="welcome">
              <h1>Novo documento</h1>
              <p>Escolha o tipo de trabalho. A formatação segue a ABNT.</p>
              <TemplatePicker onPick={create} />
              <button type="button" className="import-link" onClick={() => fileInput.current?.click()} disabled={importing}>
                <FolderOpen size={15} strokeWidth={1.6} /> {importing ? "Abrindo…" : "Abrir um arquivo do Word (.docx) ou do Norma (.norma)"}
              </button>
            </div>
          </div>
        ) : view === "write" ? null : view === "data" ? (
          <DataPanel key={`${doc.id}:${restored}`} doc={doc} onChange={update} onError={(text) => setToast({ text, error: true })} />
        ) : view === "refs" ? (
          <ReferencesPanel references={doc.references} cited={citedRefs(doc.body)} onChange={(references) => update({ ...doc, references })} onNotice={(text) => setToast({ text })} />
        ) : (
          model && <PreviewPanel model={model} zoom={zoom.preview} />
        )}
      </main>
      {doc && waiting.length > 0 && reviewing && (
        <SuggestionsPanel
          key={doc.id}
          suggestions={waiting}
          doc={doc}
          busy={deciding}
          onAccept={acceptSuggestions}
          onRefuse={suggestions.refuse}
          onReveal={(s) => {
            setView("write");
            // Espera o editor aparecer para poder rolar até o ponto.
            requestAnimationFrame(() => {
              if (!suggestions.reveal(s)) setToast({ text: "Esse trecho mudou e não foi encontrado.", error: true });
            });
          }}
          onClose={() => setReviewing(false)}
        />
      )}
      <span className="sr-only" role="status">
        {waiting.length > 0 && `${waiting.length === 1 ? "1 sugestão" : `${waiting.length} sugestões`} de ${clientName(waiting[waiting.length - 1])} para revisar.`}
      </span>

      {picking && (
        <Dialog label="Novo documento" wide onClose={() => setPicking(false)}>
            <div className="modal-head">
              <h2>Novo documento</h2>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => setPicking(false)}>
                <X size={16} />
              </button>
            </div>
            <TemplatePicker onPick={create} />
            <button type="button" className="import-link" onClick={() => fileInput.current?.click()} disabled={importing}>
              <FolderOpen size={15} strokeWidth={1.6} /> {importing ? "Abrindo…" : "Abrir um arquivo do Word (.docx) ou do Norma (.norma)"}
            </button>
        </Dialog>
      )}

      {historyOpen && doc && <HistoryDialog docId={doc.id} onSave={keepVersion} onRestore={restoreVersion} onClose={() => setHistoryOpen(false)} />}

      {crossref && editor && (
        <CrossrefDialog
          editor={editor}
          target={crossref.target}
          onSubmit={submitCrossref}
          onRemove={crossref.pos !== null ? removeCrossref : undefined}
          onClose={() => setCrossref(null)}
        />
      )}

      {note && (
        <NoteDialog
          initial={note.text}
          editing={note.pos !== null}
          onSubmit={submitNote}
          onRemove={note.pos !== null ? removeNote : undefined}
          onClose={() => setNote(null)}
        />
      )}

      <input
        ref={fileInput}
        type="file"
        accept=".docx,.norma,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) importFile(file);
        }}
      />

      {citation && doc && (
        <CitationDialog
          references={disambiguate(doc.references)}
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

      {newerFile !== null && (
        <NewerFileDialog
          app={newerFile}
          onUpdate={updates.version ? () => (setNewerFile(null), setUpdatesOpen(true)) : undefined}
          onClose={() => setNewerFile(null)}
        />
      )}
      {settingsOpen && (
        <SettingsDialog theme={theme} onTheme={setTheme} assistants={inTauri ? assistants : undefined} docs={docs} current={doc?.id} onClose={() => setSettingsOpen(false)} />
      )}
      {updatesOpen && <UpdateDialog updates={updates} onClose={() => setUpdatesOpen(false)} />}
      {updates.found && !updatesOpen && !noticeClosed && (
        <div className="update-notice" role="status">
          <span>O Norma {updates.found.version} está disponível.</span>
          <button type="button" className="btn primary" onClick={() => (setNoticeClosed(true), setUpdatesOpen(true))}>
            Ver novidades
          </button>
          <button type="button" className="btn" onClick={() => setNoticeClosed(true)}>
            Agora não
          </button>
        </div>
      )}

      {toast && (
        <div className={`toast${toast.error ? " is-error" : ""}`} role="status" onClick={() => setToast(null)}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
