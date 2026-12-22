import { FileText, FolderOpen, PanelLeftClose, Plus, Settings, Trash2 } from "lucide-react";
import { useState } from "react";
import { templateById } from "../abnt/templates";
import type { DocSummary } from "../types";

interface Props {
  open: boolean;
  docs: DocSummary[];
  currentId: string | null;
  onToggle: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onImport: () => void;
  onDelete: (id: string) => void;
  /** Versão instalada; vazia quando o app não se atualiza. */
  version: string;
  newVersion?: string;
  onUpdates: () => void;
  /** Se assistentes de IA têm acesso agora. */
  assistantsOn: boolean;
  onSettings: () => void;
}

const when = (ms: number) => {
  const d = new Date(ms);
  const today = new Date();
  if (d.toDateString() === today.toDateString())
    return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
};

export function Sidebar({ open, docs, currentId, onToggle, onOpen, onNew, onImport, onDelete, version, newVersion, onUpdates, assistantsOn, onSettings }: Props) {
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
          <Plus size={16} strokeWidth={1.6} /> Novo documento
        </button>
        <button type="button" className="side-link" onClick={onImport} title="Word (.docx) ou backup do Norma (.norma): Ctrl+O">
          <FolderOpen size={16} strokeWidth={1.6} /> Abrir arquivo…
        </button>
      </div>

      <nav className="doc-list" aria-label="Documentos">
        {docs.length === 0 && <p className="sidebar-empty">Nenhum documento.</p>}
        {docs.map((d) => (
          <div key={d.id} className={`doc-item${d.id === currentId ? " is-current" : ""}`}>
            {confirming === d.id ? (
              <div className="doc-confirm">
                <span>Excluir este documento e o histórico dele?</span>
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
                  <FileText className="doc-icon" size={16} strokeWidth={1.6} />
                  <span className="doc-text">
                    <span className="doc-title">{d.title.trim() || "Sem título"}</span>
                    <span className="doc-sub">
                      {templateById(d.template).name}, {when(d.updatedAt)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="doc-delete"
                  title="Excluir"
                  aria-label={`Excluir ${d.title || "documento"}`}
                  onClick={() => setConfirming(d.id)}
                >
                  <Trash2 size={15} strokeWidth={1.6} />
                </button>
              </>
            )}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <button type="button" className="side-link" onClick={onSettings}>
          <Settings size={16} strokeWidth={1.6} /> Configurações
          {assistantsOn && <span className="side-state" role="img" aria-label="Assistentes de IA com acesso" title="Assistentes de IA com acesso" />}
        </button>
        {version && (
          <button type="button" className={`version-btn${newVersion ? " is-new" : ""}`} onClick={onUpdates} title="Atualizações">
            {newVersion ? `Atualizar para a ${newVersion}` : `Versão ${version}`}
          </button>
        )}
      </div>
    </aside>
  );
}
