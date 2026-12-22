import { X } from "lucide-react";
import { Dialog } from "./Dialog";

interface Props {
  /** Versão do Norma que criou o arquivo; vazia se o arquivo não diz. */
  app: string;
  /** Abre a janela de atualizações; ausente quando o app não se atualiza. */
  onUpdate?: () => void;
  onClose: () => void;
}

/** Aviso de que o backup veio de uma versão mais nova: ele não é aberto. */
export function NewerFileDialog({ app, onUpdate, onClose }: Props) {
  return (
    <Dialog label="Arquivo de uma versão mais nova" onClose={onClose}>
      <div className="modal-head">
        <h2>Arquivo de uma versão mais nova</h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <p className="update-text">
        Este documento foi salvo {app ? `pelo Norma ${app}` : "por uma versão mais nova do Norma"}. Abri-lo aqui poderia perder
        conteúdo, então nada foi importado, e o arquivo continua como estava.
      </p>
      <p className="muted update-text">Atualize o Norma e abra o arquivo de novo.</p>
      <div className="form-actions">
        <span className="tool-spacer" />
        <button type="button" className={`btn${onUpdate ? "" : " primary"}`} onClick={onClose}>
          Fechar
        </button>
        {onUpdate && (
          <button type="button" className="btn primary" onClick={onUpdate}>
            Ver atualizações
          </button>
        )}
      </div>
    </Dialog>
  );
}
