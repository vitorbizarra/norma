import { RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeDoc } from "../abnt/templates";
import { deleteVersion, listVersions, loadVersion, renderPages, type Version } from "../api";
import { toExportModel } from "../export/model";
import type { NormaDoc } from "../types";
import { Dialog } from "./Dialog";

interface Props {
  docId: string;
  /** Guarda o documento como está agora, com um nome opcional. */
  onSave: (name: string) => Promise<void>;
  onRestore: (doc: NormaDoc) => Promise<void>;
  onClose: () => void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const when = (ms: number) => {
  const d = new Date(ms);
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return `Hoje, ${time}`;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${d.toLocaleDateString("pt-BR", { day: "numeric", month: "short", ...(!sameYear && { year: "numeric" }) })}, ${time}`;
};

/** Versões guardadas do documento, com a prévia da escolhida. */
export function HistoryDialog({ docId, onSave, onRestore, onClose }: Props) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  /** Versão mostrada: o documento e as páginas dele, como endereços de imagem. */
  const [shown, setShown] = useState<{ doc: NormaDoc; pages: string[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const refresh = useCallback(async () => {
    const list = await listVersions(docId);
    setVersions(list);
    setCurrent((id) => (list.some((v) => v.id === id) ? id : (list[0]?.id ?? null)));
  }, [docId]);
  useEffect(() => {
    refresh().catch((e) => (setVersions([]), setError(`Não foi possível ler o histórico: ${message(e)}`)));
  }, [refresh]);

  useEffect(() => {
    setShown(null);
    setConfirming(false);
    if (current === null) return;
    let cancelled = false;
    let urls: string[] = [];
    // Uma pausa, para as setas passarem pela lista sem diagramar cada versão.
    const timer = setTimeout(async () => {
      try {
        const doc = normalizeDoc(await loadVersion(docId, current));
        if (cancelled) return;
        const svgs = await renderPages(toExportModel(doc));
        if (cancelled) return;
        urls = svgs.map((s) => URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })));
        setShown({ doc, pages: urls });
        setError("");
      } catch (e) {
        if (!cancelled) setError(`Não foi possível mostrar esta versão: ${message(e)}`);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      urls.forEach(URL.revokeObjectURL);
    };
  }, [docId, current]);

  const act = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    act(async () => {
      await onSave(name.trim());
      setName("");
      setCurrent(null);
      await refresh();
    });

  return (
    <Dialog label="Histórico de versões" size="full" onClose={onClose}>
      <div className="modal-head">
        <h2>Histórico de versões</h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="history">
        <div className="history-side">
          <form
            className="history-save"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input ref={input} aria-label="Nome da versão (opcional)" placeholder="Nome, como “Antes da banca”" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="btn" disabled={busy}>
              Salvar versão
            </button>
          </form>
          {versions?.length === 0 && <p className="muted">Ainda não há versões. O Norma guarda a primeira quando você começa a editar.</p>}
          {!!versions?.length && (
            <ul
              className="pick-list"
              role="listbox"
              aria-label="Versões"
              onKeyDown={(e) => {
                if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                e.preventDefault();
                const i = versions.findIndex((v) => v.id === current) + (e.key === "ArrowDown" ? 1 : -1);
                const next = versions[Math.min(versions.length - 1, Math.max(0, i))];
                setCurrent(next.id);
                e.currentTarget.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus();
              }}
            >
              {versions.map((v) => (
                <li key={v.id}>
                  <button type="button" role="option" data-id={v.id} aria-selected={v.id === current} className={v.id === current ? "is-active" : ""} onClick={() => setCurrent(v.id)}>
                    {v.name && <strong>{v.name}</strong>}
                    <span className={v.name ? "muted" : ""}>{when(v.id)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="field-hint">
            O Norma guarda uma versão a cada 10 minutos de edição. Com o tempo, fica uma por dia e, depois de 30 dias, uma por semana. As que têm nome ficam até você
            excluir. O histórico não vai no backup.
          </p>
        </div>
        <div className="history-pages" aria-busy={current !== null && !shown && !error} tabIndex={0} role="region" aria-label="Prévia da versão">
          {shown ? (
            <div className="preview-pages" style={{ "--zoom": 0.6 } as React.CSSProperties}>
              {shown.pages.map((src, i) => (
                <img key={src} src={src} className="preview-page" alt={`Página ${i + 1}`} draggable={false} loading="lazy" decoding="async" />
              ))}
            </div>
          ) : (
            current !== null && !error && <p className="muted">Diagramando…</p>
          )}
        </div>
      </div>
      {error && (
        <p className="update-text update-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        {current !== null &&
          (confirming ? (
            <>
              <span className="muted">Excluir esta versão?</span>
              <button
                type="button"
                className="btn danger-text"
                autoFocus
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await deleteVersion(docId, current);
                    await refresh();
                  })
                }
              >
                Excluir
              </button>
              <button type="button" className="btn" onClick={() => setConfirming(false)}>
                Manter
              </button>
            </>
          ) : (
            <button type="button" className="btn danger-text" disabled={busy} onClick={() => setConfirming(true)}>
              Excluir versão
            </button>
          ))}
        <span className="tool-spacer" />
        <span className="muted history-note">O documento atual também fica guardado.</span>
        <button type="button" className="btn primary" disabled={busy || !shown} onClick={() => shown && act(() => onRestore(shown.doc))}>
          <RotateCcw size={15} strokeWidth={1.6} /> Restaurar esta versão
        </button>
      </div>
    </Dialog>
  );
}
