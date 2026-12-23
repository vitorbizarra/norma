import { RefreshCw } from "lucide-react";
import type { Updates } from "../updates";

/** As notas chegam em Markdown e aparecem como texto simples. */
const plain = (notes: string) =>
  notes
    .replace(/^#+ .*\n+/, "")
    .replace(/^#+ /gm, "")
    .replace(/\*\*|`/g, "")
    .replace(/^- /gm, "• ")
    .trim();

const when = (ms: number) => {
  const d = new Date(ms);
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `hoje, às ${time}` : `em ${d.toLocaleDateString("pt-BR")}, às ${time}`;
};

/** Versão instalada, novidades da próxima e a atualização em si. */
export function UpdatesSettings({ updates }: { updates: Updates }) {
  const { installed, version, status, found, progress, error, auto, checkedAt } = updates;
  const busy = status === "checking" || status === "downloading" || status === "installing";

  const situation =
    status === "checking"
      ? "Procurando atualizações…"
      : found
        ? `A versão ${found.version} está disponível.`
        : status === "latest"
          ? "Você tem a versão mais recente."
          : "Procure para saber se há uma versão mais nova.";

  return (
    <>
      <h3 className="assist-title">Versão instalada</h3>
      <div className="storage-card">
        <div>
          <strong className="storage-size">Norma {installed}</strong>
          {version && (
            <span role="status">
              {situation}
              {checkedAt !== null && status !== "checking" && <span className="field-hint">Última verificação: {when(checkedAt)}.</span>}
            </span>
          )}
        </div>
        {version && (
          <button type="button" className="btn" aria-disabled={busy} onClick={() => !busy && updates.check()}>
            <RefreshCw size={15} strokeWidth={1.6} /> Procurar atualizações
          </button>
        )}
      </div>
      {!version && (
        <p className="muted update-text">Esta cópia foi compilada do código-fonte e não se atualiza sozinha. As versões prontas ficam em github.com/vitorbizarra/norma/releases.</p>
      )}
      {error && (
        <p className="update-text update-error" role="alert">
          {error}
        </p>
      )}

      {found && (
        <>
          <h3 className="assist-title">Novidades da versão {found.version}</h3>
          {plain(found.notes) && (
            <div className="update-notes" tabIndex={0} role="region" aria-label="Novidades">
              {plain(found.notes)}
            </div>
          )}
          {status === "downloading" && <progress className="update-progress" aria-label="Baixando a atualização" value={progress ?? undefined} max={1} />}
          <button type="button" className="btn primary" aria-disabled={busy} onClick={() => !busy && updates.install()}>
            {status === "downloading" ? "Baixando…" : status === "installing" ? "Instalando…" : "Atualizar e reiniciar"}
          </button>
          <p className="field-hint update-after">O Norma salva o documento, fecha para instalar e abre de novo. Seus documentos não são alterados.</p>
        </>
      )}

      {version && (
        <label className="assist-toggle">
          <input type="checkbox" checked={auto} onChange={(e) => updates.setAuto(e.target.checked)} />
          <span>
            Procurar atualizações automaticamente
            <span className="field-hint">Ao abrir, o Norma consulta a página dele no GitHub e avisa se houver versão nova. Nenhum documento é enviado, e nada é instalado sem você pedir.</span>
          </span>
        </label>
      )}
    </>
  );
}
