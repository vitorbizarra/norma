import { FileText, FolderOpen, Moon, PanelLeftClose, Plus, Sun, Trash2 } from "lucide-react";
import { useState } from "react";
import { templateById } from "../abnt/templates";
import type { DocSummary } from "../types";

interface Props {
  open: boolean;
  docs: DocSummary[];
  currentId: string | null;
  theme: "light" | "dark";
  onToggle: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onImport: () => void;
  onDelete: (id: string) => void;
  onTheme: () => void;
}

const when = (ms: number) => {
  const d = new Date(ms);
  const today = new Date();
  if (d.toDateString() === today.toDateString())
    return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
};

export function Sidebar({ open, docs, currentId, theme, onToggle, onOpen, onNew, onImport, onDelete, onTheme }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <aside className={`sidebar${open ? "" : " is-closed"}`} aria-hidden={!open}>
      <div className="sidebar-head">
        <span className="brand">Norma</span>
        <button type="button" className="icon-btn" onClick={onToggle} title="Recolher menu (Ctrl+\)" aria-label="Recolher menu">
          <PanelLeftClose size={17} strokeWidth={1.7} />
        </button>
      </div>

      <button type="button" className="new-doc" onClick={onNew}>
        <Plus size={16} strokeWidth={1.8} /> Novo documento
      </button>
      <button type="button" className="open-doc" onClick={onImport} title="Abrir arquivo do Word (Ctrl+O)">
        <FolderOpen size={15} strokeWidth={1.7} /> Abrir .docx
      </button>

      <div className="sidebar-label">Recentes</div>
      <nav className="doc-list">
        {docs.length === 0 && <p className="sidebar-empty">Seus documentos aparecem aqui.</p>}
        {docs.map((d) => (
          <div key={d.id} className={`doc-item${d.id === currentId ? " is-current" : ""}`}>
            {confirming === d.id ? (
              <div className="doc-confirm">
                <span>Excluir?</span>
                <button type="button" className="link-btn danger" onClick={() => (onDelete(d.id), setConfirming(null))}>
                  Excluir
                </button>
                <button type="button" className="link-btn" onClick={() => setConfirming(null)}>
                  Cancelar
                </button>
              </div>
            ) : (
              <>
                <button type="button" className="doc-open" onClick={() => onOpen(d.id)}>
                  <FileText size={15} strokeWidth={1.6} className="doc-icon" />
                  <span className="doc-text">
                    <span className="doc-title">{d.title.trim() || "Sem título"}</span>
                    <span className="doc-sub">
                      {templateById(d.template).name} · {when(d.updatedAt)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn doc-delete"
                  title="Excluir"
                  aria-label={`Excluir ${d.title || "documento"}`}
                  onClick={() => setConfirming(d.id)}
                >
                  <Trash2 size={14} strokeWidth={1.7} />
                </button>
              </>
            )}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <button type="button" className="theme-btn" onClick={onTheme}>
          {theme === "dark" ? <Sun size={15} strokeWidth={1.7} /> : <Moon size={15} strokeWidth={1.7} />}
          {theme === "dark" ? "Tema claro" : "Tema escuro"}
        </button>
      </div>
    </aside>
  );
}
