import { PanelLeftClose } from "lucide-react";
import { useState } from "react";
import { templateById } from "../abnt/templates";
import type { ThemeChoice } from "../theme";
import type { DocSummary } from "../types";
import { ThemeSwitcher } from "./ThemeSwitcher";

interface Props {
  open: boolean;
  docs: DocSummary[];
  currentId: string | null;
  theme: ThemeChoice;
  onToggle: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onImport: () => void;
  onDelete: (id: string) => void;
  onTheme: (v: ThemeChoice) => void;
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
          <PanelLeftClose size={16} strokeWidth={1.5} />
        </button>
      </div>

      <div className="sidebar-actions">
        <button type="button" className="side-link" onClick={onNew}>
          Novo documento
        </button>
        <button type="button" className="side-link" onClick={onImport} title="Ctrl+O">
          Abrir .docx…
        </button>
      </div>

      <nav className="doc-list" aria-label="Documentos">
        {docs.length === 0 && <p className="sidebar-empty">Nenhum documento.</p>}
        {docs.map((d) => (
          <div key={d.id} className={`doc-item${d.id === currentId ? " is-current" : ""}`}>
            {confirming === d.id ? (
              <div className="doc-confirm">
                <span>Excluir este documento?</span>
                <span className="doc-confirm-actions">
                  <button type="button" className="link-btn danger" onClick={() => (onDelete(d.id), setConfirming(null))}>
                    Excluir
                  </button>
                  <button type="button" className="link-btn" onClick={() => setConfirming(null)}>
                    Cancelar
                  </button>
                </span>
              </div>
            ) : (
              <>
                <button type="button" className="doc-open" onClick={() => onOpen(d.id)}>
                  <span className="doc-title">{d.title.trim() || "Sem título"}</span>
                  <span className="doc-sub">
                    {templateById(d.template).name}, {when(d.updatedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  className="doc-delete"
                  aria-label={`Excluir ${d.title || "documento"}`}
                  onClick={() => setConfirming(d.id)}
                >
                  Excluir
                </button>
              </>
            )}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <ThemeSwitcher value={theme} onChange={onTheme} />
      </div>
    </aside>
  );
}
