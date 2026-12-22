import { Check, Copy, Plug, X } from "lucide-react";
import { useEffect, useState } from "react";
import { mcpCommand, mcpConnect } from "../api";
import { CLIENTS, clientOf } from "../mcp/clients";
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

const SUGGEST = "Sugira correções de português para a introdução do meu trabalho no Norma.";

type Step = "idle" | "opening" | "opened" | "missing" | "failed";

/** Conecta um assistente de IA em três passos: escolher os documentos, conectar e perguntar. */
export function AssistantsDialog({ assistants: a, docs, current, onClose }: Props) {
  const [command, setCommand] = useState("");
  const [copied, setCopied] = useState("");
  const [step, setStep] = useState<Step>("idle");
  // Começa pelo último que se conectou.
  const [client, setClient] = useState(() => (a.connected.length ? clientOf(a.connected[0]) : CLIENTS[0]));
  const connected = a.connected.some((id) => clientOf(id) === client);
  useEffect(() => {
    mcpCommand().then(setCommand, () => {});
    // Na primeira vez, sugere o documento aberto. Nada é lido até a pessoa ligar o acesso.
    if (!a.on && !a.docs.length && current) a.allow(current, true);
  }, []);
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
      setStep((await mcpConnect(client.id)) ? "opened" : "missing");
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
      <p className="update-text">Converse com um assistente, como o Claude ou o ChatGPT, sobre o seu trabalho. Ele lê o texto, aponta o que falta e vê as páginas. Se você permitir, também sugere mudanças, e nada entra sem você aceitar.</p>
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

      <h3 className="assist-title">2. Conecte o assistente que você usa</h3>
      <div className="assist-apps" role="group" aria-label="Assistente">
        {CLIENTS.map((c) => (
          <button
            key={c.id}
            type="button"
            className="btn"
            aria-pressed={c === client}
            onClick={() => {
              setClient(c);
              setStep("idle");
            }}
          >
            {c.name}
          </button>
        ))}
      </div>
      {client.note && <p className="muted update-text">{client.note}</p>}
      <div className="assist-connect">
        {client.oneClick && (
          <button type="button" className={connected ? "btn" : "btn primary"} disabled={step === "opening"} onClick={connect}>
            <Plug size={15} strokeWidth={1.6} /> {connected ? "Conectar de novo" : `Conectar ao ${client.name}`}
          </button>
        )}
        {!client.oneClick && !a.on && (
          <button type="button" className="btn primary" onClick={() => a.setOn(true)}>
            <Plug size={15} strokeWidth={1.6} /> Permitir o acesso
          </button>
        )}
        <span className="assist-status" role="status">
          {connected && a.on && (
            <>
              <Check size={15} /> Conectado
            </>
          )}
          {connected && !a.on && "Acesso desligado"}
          {!connected && step === "opened" && "Esperando a sua confirmação…"}
        </span>
      </div>
      {client.oneClick && step === "missing" && (
        <p className="update-text" role="alert">
          Não encontrei o {client.name} neste computador. Instale em <strong className="assist-link">{client.oneClick.where}</strong>, abra uma vez e clique em Conectar de novo.
        </p>
      )}
      {step === "failed" && (
        <p className="update-text update-error" role="alert">
          Não foi possível preparar a conexão. Feche o Norma, abra e tente de novo.
        </p>
      )}
      {client.oneClick && !connected && step !== "missing" && step !== "failed" && <p className="field-hint">{client.oneClick.confirm}</p>}
      {client.steps?.length === 1 && <p className="update-text">{client.steps[0]}</p>}
      {client.steps && client.steps.length > 1 && (
        <ol className="assist-steps">
          {client.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
      {command &&
        client.snippets?.map((s) => {
          const code = s.code(command, client.id === "other" ? "mcp" : `mcp-${client.id}`);
          return (
            <div key={s.label} className="assist-snippet">
              <span className="field-hint">{s.label}</span>
              <div>
                <pre className="assist-config" tabIndex={0} aria-label={s.label}>
                  {code}
                </pre>
                <button type="button" className="icon-btn" aria-label={`Copiar: ${s.label}`} title="Copiar" onClick={(e) => copy(code, e.currentTarget.previousElementSibling)}>
                  {copied === code ? <Check size={15} /> : <Copy size={15} strokeWidth={1.6} />}
                </button>
              </div>
            </div>
          );
        })}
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

      <label className="assist-toggle">
        <input type="checkbox" checked={a.suggest} onChange={(e) => a.setSuggest(e.target.checked)} />
        <span>
          Pode sugerir mudanças
          <span className="field-hint">As sugestões aparecem ao lado do texto aberto, para você aceitar ou recusar. Muitas universidades pedem para declarar o uso de IA: confira a regra da sua.</span>
        </span>
      </label>

      <h3 className="assist-title">3. Pergunte</h3>
      <ul className="assist-questions">
        {[...QUESTIONS, ...(a.suggest ? [SUGGEST] : [])].map((q) => (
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
