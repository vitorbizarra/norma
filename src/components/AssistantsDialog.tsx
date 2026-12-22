import { Copy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { mcpCommand } from "../api";
import type { Assistants } from "../mcp/useAssistants";
import type { DocSummary } from "../types";
import { Dialog } from "./Dialog";

interface Props {
  assistants: Assistants;
  docs: DocSummary[];
  onClose: () => void;
}

/** Liga o acesso de assistentes de IA e escolhe os documentos que eles podem ler. */
export function AssistantsDialog({ assistants: a, docs, onClose }: Props) {
  const [command, setCommand] = useState("");
  const [copied, setCopied] = useState("");
  const pre = useRef<HTMLPreElement>(null);
  useEffect(() => {
    mcpCommand().then(setCommand, () => {});
  }, []);
  const config = JSON.stringify({ mcpServers: { norma: { command, args: ["mcp"] } } }, null, 2);

  const copy = async () => {
    const ok = await navigator.clipboard.writeText(config).then(
      () => true,
      () => {
        // Sem acesso à área de transferência, copia pela seleção, que fica pronta para o Ctrl+C.
        if (pre.current) getSelection()?.selectAllChildren(pre.current);
        return document.execCommand("copy");
      },
    );
    setCopied(ok ? "Configuração copiada." : "Não foi possível copiar. Use Ctrl+C no texto selecionado.");
  };

  return (
    <Dialog label="Assistentes de IA" wide onClose={onClose}>
      <div className="modal-head">
        <h2>Assistentes de IA</h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <p className="muted update-text">
        Programas compatíveis com MCP, como o Claude, podem ler os documentos que você liberar, conferir pendências e ver as páginas. Eles não alteram nada.
      </p>
      <p className="update-text">
        O que o assistente lê pode ser enviado ao serviço de IA que ele usa. Confira se a sua universidade permite e não libere dados de outras pessoas sem autorização.
      </p>
      <label className="assist-toggle">
        <input type="checkbox" checked={a.on} onChange={(e) => a.setOn(e.target.checked)} />
        <span>
          Permitir o acesso enquanto o Norma está aberto
          <span className="field-hint">O assistente também poderá buscar obras por DOI e ISBN na internet. Só o código é enviado.</span>
        </span>
      </label>
      {a.error && (
        <p className="update-text update-error" role="alert">
          {a.error}
        </p>
      )}

      {a.on && (
        <>
          <h3 className="assist-title">Documentos liberados</h3>
          {docs.length === 0 && <p className="muted">Nenhum documento.</p>}
          {docs.length > 0 && (
            <ul className="import-list assist-docs">
              {docs.map((d) => (
                <li key={d.id}>
                  <label>
                    <input type="checkbox" checked={a.docs.includes(d.id)} onChange={(e) => a.allow(d.id, e.target.checked)} />
                    <span>{d.title.trim() || "Sem título"}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}

          <h3 className="assist-title">Conectar</h3>
          <p className="muted update-text">Cole isto na configuração de servidores MCP do assistente e reinicie-o.</p>
          <pre ref={pre} className="assist-config" tabIndex={0} aria-label="Configuração do servidor MCP">
            {config}
          </pre>
          <button type="button" className="btn" disabled={!command} onClick={copy}>
            <Copy size={15} strokeWidth={1.6} /> Copiar configuração
          </button>
          <span className="assist-copied" role="status">
            {copied}
          </span>
          <p className="field-hint assist-last">
            {a.last
              ? `Último pedido: ${a.last.tool}${a.last.title ? `, em “${a.last.title}”` : ""}, às ${new Date(a.last.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`
              : "Nenhum pedido desde que o Norma foi aberto."}
          </p>
        </>
      )}
      <div className="form-actions">
        <span className="tool-spacer" />
        <button type="button" className="btn primary" onClick={onClose}>
          Concluir
        </button>
      </div>
    </Dialog>
  );
}
