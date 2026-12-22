import { Check, Copy, Plug, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { mcpCommand, mcpConnectClaude } from "../api";
import type { Assistants } from "../mcp/useAssistants";
import type { DocSummary } from "../types";
import { Dialog } from "./Dialog";

interface Props {
  assistants: Assistants;
  docs: DocSummary[];
  /** Id do documento aberto. */
  current?: string;
  onClose: () => void;
}

const QUESTIONS = ["O que falta no meu trabalho no Norma?", "Leia a introdução do meu trabalho no Norma e aponte o que está confuso.", "Quais referências do meu trabalho no Norma não foram citadas?"];

type Step = "idle" | "opening" | "opened" | "missing" | "failed";

/** Conecta um assistente de IA em três passos: escolher os documentos, conectar e perguntar. */
export function AssistantsDialog({ assistants: a, docs, current, onClose }: Props) {
  const [command, setCommand] = useState("");
  const [copied, setCopied] = useState("");
  const [step, setStep] = useState<Step>("idle");
  const pre = useRef<HTMLPreElement>(null);
  useEffect(() => {
    mcpCommand().then(setCommand, () => {});
    // Na primeira vez, sugere o documento aberto. Nada é lido até a pessoa ligar o acesso.
    if (!a.on && !a.docs.length && current) a.allow(current, true);
  }, []);
  const config = JSON.stringify({ mcpServers: { norma: { command, args: ["mcp"] } } }, null, 2);
  // O documento aberto vem primeiro.
  const sorted = [...docs].sort((x, y) => Number(y.id === current) - Number(x.id === current));

  const copy = async (text: string, from: Element | null) => {
    const ok = await navigator.clipboard.writeText(text).then(
      () => true,
      () => {
        // Sem acesso à área de transferência, copia pela seleção, que fica pronta para o Ctrl+C.
        if (from) getSelection()?.selectAllChildren(from);
        return document.execCommand("copy");
      },
    );
    setCopied(ok ? text : "");
  };

  const connect = async () => {
    setStep("opening");
    a.setOn(true);
    try {
      setStep((await mcpConnectClaude()) ? "opened" : "missing");
    } catch {
      setStep("failed");
    }
  };

  return (
    <Dialog label="Assistentes de IA" wide onClose={onClose}>
      <div className="modal-head">
        <h2>Assistentes de IA</h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <p className="update-text">Converse com o Claude sobre o seu trabalho. Ele lê o texto, aponta o que falta e vê as páginas, mas não altera nada.</p>
      <p className="muted update-text">
        O que ele lê é enviado ao serviço de IA. Confira se a sua universidade permite e não libere dados de outras pessoas sem autorização.
      </p>

      <h3 className="assist-title">1. Escolha o que ele pode ler</h3>
      {docs.length === 0 && <p className="muted">Nenhum documento.</p>}
      {docs.length > 0 && (
        <ul className="import-list assist-docs">
          {sorted.map((d) => (
            <li key={d.id}>
              <label>
                <input type="checkbox" checked={a.docs.includes(d.id)} onChange={(e) => a.allow(d.id, e.target.checked)} />
                <span>
                  {d.title.trim() || "Sem título"}
                  {d.id === current && <span className="muted"> (aberto agora)</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      <h3 className="assist-title">2. Conecte</h3>
      <div className="assist-connect">
        <button type="button" className={a.connected ? "btn" : "btn primary"} disabled={step === "opening"} onClick={connect}>
          <Plug size={15} strokeWidth={1.6} /> {a.connected ? "Conectar de novo" : "Conectar ao Claude"}
        </button>
        <span className="assist-status" role="status">
          {a.connected && a.on && (
            <>
              <Check size={15} /> Conectado
            </>
          )}
          {a.connected && !a.on && "Acesso desligado"}
          {!a.connected && step === "opened" && "Esperando a sua confirmação no Claude…"}
        </span>
      </div>
      {step === "missing" && (
        <p className="update-text" role="alert">
          Não encontrei o Claude neste computador. Instale o aplicativo em <strong className="assist-link">claude.com/download</strong>, entre na sua conta e clique em Conectar de novo.
        </p>
      )}
      {step === "failed" && (
        <p className="update-text update-error" role="alert">
          Não foi possível preparar a conexão. Feche o Norma, abra e tente de novo.
        </p>
      )}
      {(step === "idle" || step === "opening" || step === "opened") && !a.connected && (
        <p className="field-hint">O Claude vai abrir e mostrar o Norma. Clique em Instalar e volte aqui.</p>
      )}
      {a.error && (
        <p className="update-text update-error" role="alert">
          {a.error}
        </p>
      )}
      <label className="assist-toggle">
        <input type="checkbox" checked={a.on} onChange={(e) => a.setOn(e.target.checked)} />
        <span>
          Permitir o acesso enquanto o Norma está aberto
          <span className="field-hint">Desmarque para interromper na hora. O assistente também pode buscar obras por DOI e ISBN na internet; só o código é enviado.</span>
        </span>
      </label>

      <h3 className="assist-title">3. Pergunte no Claude</h3>
      <ul className="assist-questions">
        {QUESTIONS.map((q) => (
          <li key={q}>
            <span>{q}</span>
            <button type="button" className="icon-btn" aria-label={`Copiar a pergunta: ${q}`} title="Copiar" onClick={(e) => copy(q, e.currentTarget.previousElementSibling)}>
              {copied === q ? <Check size={15} /> : <Copy size={15} strokeWidth={1.6} />}
            </button>
          </li>
        ))}
      </ul>
      {a.last && (
        <p className="field-hint">
          {a.last.title ? `Última leitura: “${a.last.title}”` : "Último pedido"}, às {new Date(a.last.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.
        </p>
      )}

      <details className="assist-other">
        <summary>Usar outro assistente</summary>
        <p className="muted update-text">Para programas compatíveis com MCP. Cole isto na configuração de servidores MCP do programa e reinicie-o.</p>
        <pre ref={pre} className="assist-config" tabIndex={0} aria-label="Configuração do servidor MCP">
          {config}
        </pre>
        <button type="button" className="btn" disabled={!command} onClick={() => copy(config, pre.current)}>
          {copied === config ? <Check size={15} /> : <Copy size={15} strokeWidth={1.6} />} Copiar configuração
        </button>
      </details>
      <span className="sr-only" role="status">
        {copied && "Copiado."}
      </span>
      <div className="form-actions">
        <span className="tool-spacer" />
        <button type="button" className="btn primary" onClick={onClose}>
          Concluir
        </button>
      </div>
    </Dialog>
  );
}
