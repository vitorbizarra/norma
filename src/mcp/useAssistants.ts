import { useCallback, useEffect, useRef, useState } from "react";
import { inTauri, mcpReply, mcpStart, mcpStop, onToolCall } from "../api";
import { Suggestions } from "./suggestions";
import { runTool, type Access } from "./tools";

/** Preferência do usuário; fica fora do documento e do backup. */
interface Settings {
  on: boolean;
  /** Ids dos documentos liberados. */
  docs: string[];
  /** Os assistentes podem sugerir mudanças, que a pessoa aceita ou recusa. */
  suggest: boolean;
  /** Assistentes que já se conectaram neste computador, do último para o primeiro. */
  connected: string[];
}

const KEY = "norma.assistants";

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

function read(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      on: s.on === true,
      docs: strings(s.docs),
      suggest: s.suggest === true,
      connected: strings(s.connected),
    };
  } catch {
    return { on: false, docs: [], suggest: false, connected: [] };
  }
}

export interface Assistants extends Settings {
  error: string;
  /** Último pedido atendido, nesta sessão. */
  last: { title: string; at: number } | null;
  suggestions: Suggestions;
  setOn: (on: boolean) => void;
  setSuggest: (on: boolean) => void;
  allow: (id: string, allowed: boolean) => void;
}

/**
 * Acesso de assistentes de IA (MCP): desligado até o usuário ligar, e só aos documentos que ele
 * liberar. Com `ready` falso, a lista de documentos ainda está carregando, e ninguém é atendido.
 */
export function useAssistants(all: Pick<Access, "documents" | "load">, ready: boolean): Assistants {
  const [settings, setSettings] = useState(read);
  const [error, setError] = useState("");
  const [last, setLast] = useState<Assistants["last"]>(null);
  const [suggestions] = useState(() => new Suggestions());
  const current = useRef({ settings, all });
  current.current = { settings, all };

  useEffect(() => localStorage.setItem(KEY, JSON.stringify(settings)), [settings]);

  useEffect(() => {
    if (!inTauri || !settings.on || !ready) return;
    const listening = onToolCall(async ({ id, tool, args, client }) => {
      const name = client || "other";
      setSettings((s) => (s.connected[0] === name ? s : { ...s, connected: [name, ...s.connected.filter((c) => c !== name)] }));
      // Aviso de que o assistente iniciou a ponte: não pede nada.
      if (tool === "hello") {
        mcpReply(id, { content: [] }).catch(() => {});
        return;
      }
      // Lido a cada pedido: tirar a permissão vale na hora.
      const documents = () => current.current.all.documents().filter((d) => current.current.settings.docs.includes(d.id));
      const title = documents().find((d) => d.id === args.document)?.title ?? "";
      const reply = await runTool(tool, args, {
        documents,
        load: (doc) => current.current.all.load(doc),
        suggestions,
        canSuggest: () => current.current.settings.suggest,
        client,
      });
      setLast({ title, at: Date.now() });
      mcpReply(id, reply).catch(() => {});
    });
    setError("");
    // Só abre o canal com alguém já ouvindo, para nenhum pedido se perder.
    listening.then(mcpStart).catch((e) => {
      setError(String(e));
      setSettings((s) => ({ ...s, on: false }));
    });
    return () => {
      listening.then((off) => (off(), mcpStop())).catch(() => {});
    };
  }, [settings.on, ready]);

  const setOn = useCallback((on: boolean) => setSettings((s) => ({ ...s, on })), []);
  const setSuggest = useCallback((suggest: boolean) => setSettings((s) => ({ ...s, suggest })), []);
  const allow = useCallback(
    (id: string, allowed: boolean) => setSettings((s) => ({ ...s, docs: allowed ? [...new Set([...s.docs, id])] : s.docs.filter((d) => d !== id) })),
    [],
  );
  return { ...settings, error, last, suggestions, setOn, setSuggest, allow };
}
