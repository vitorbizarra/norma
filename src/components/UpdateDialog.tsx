import { X } from "lucide-react";
import type { Updates } from "../updates";
import { Dialog } from "./Dialog";

interface Props {
  updates: Updates;
  onClose: () => void;
}

/** As notas chegam em Markdown e aparecem como texto simples. */
const plain = (notes: string) =>
  notes
    .replace(/^#+ .*\n+/, "")
    .replace(/^#+ /gm, "")
    .replace(/\*\*|`/g, "")
    .replace(/^- /gm, "• ")
    .trim();

/** Versão instalada, novidades da próxima e a atualização em si. */
export function UpdateDialog({ updates, onClose }: Props) {
  const { version, status, found, progress, error, auto } = updates;
  const busy = status === "downloading" || status === "installing";

  return (
    <Dialog label="Atualizações" onClose={onClose}>
      <div className="modal-head">
        <h2>Atualizações</h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <p className="muted update-text">
        Versão instalada: {version}.{status === "latest" && " É a mais recente."}
      </p>
      {found && (
        <>
          <p className="update-text">
            <strong>A versão {found.version} está disponível.</strong>
          </p>
          {plain(found.notes) && (
            <div className="update-notes" tabIndex={0} role="region" aria-label="Novidades">
              {plain(found.notes)}
            </div>
          )}
          <p className="field-hint update-text">
            O Norma salva o documento, fecha para instalar e abre de novo. Seus documentos não são alterados.
          </p>
        </>
      )}
      {status === "downloading" && (
        <progress className="update-progress" aria-label="Baixando a atualização" value={progress ?? undefined} max={1} />
      )}
      {error && (
        <p className="update-text update-error" role="alert">
          {error}
        </p>
      )}
      <label className="toggle-row">
        <input type="checkbox" checked={auto} onChange={(e) => updates.setAuto(e.target.checked)} />
        <span>
          <span className="toggle-label">Verificar ao abrir o Norma</span>
          <span className="field-hint">Consulta a página do Norma no GitHub. Nenhum documento é enviado, e nada é instalado sem você pedir.</span>
        </span>
      </label>
      <div className="form-actions">
        <span className="tool-spacer" />
        <button type="button" className={`btn${found ? "" : " primary"}`} disabled={busy || status === "checking"} onClick={() => updates.check()}>
          {status === "checking" ? "Verificando…" : "Verificar agora"}
        </button>
        {found && (
          <button type="button" className="btn primary" disabled={busy || status === "checking"} onClick={updates.install}>
            {status === "downloading" ? "Baixando…" : status === "installing" ? "Instalando…" : "Atualizar e reiniciar"}
          </button>
        )}
      </div>
    </Dialog>
  );
}
