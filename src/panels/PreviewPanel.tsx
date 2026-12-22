import { useEffect, useRef, useState } from "react";
import { inTauri, renderPages } from "../api";
import type { ExportModel } from "../export/model";

/** Páginas exatamente como vão para o PDF, diagramadas pelo Typst. */
export function PreviewPanel({ model, zoom }: { model: ExportModel; zoom: number }) {
  const [pages, setPages] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const urls = useRef<string[]>([]);
  const json = JSON.stringify(model);

  useEffect(() => {
    if (!inTauri) {
      setError("A prévia paginada usa o motor de diagramação do aplicativo. Abra o Norma pelo Tauri para vê-la.");
      return;
    }
    let cancelled = false;
    setBusy(true);
    const timer = setTimeout(() => {
      renderPages(JSON.parse(json))
        .then((svgs) => {
          if (cancelled) return;
          const next = svgs.map((s) => URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })));
          urls.current.forEach(URL.revokeObjectURL);
          urls.current = next;
          setPages(next);
          setError(null);
        })
        .catch((e) => !cancelled && setError(String(e)))
        .finally(() => !cancelled && setBusy(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [json]);

  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), []);

  return (
    <div className="preview-scroll">
      <div className="preview-status" aria-live="polite">
        {busy ? "Diagramando…" : pages.length ? `${pages.length} ${pages.length === 1 ? "página" : "páginas"}` : ""}
      </div>
      {error && <div className="empty">{error}</div>}
      <div className="preview-pages" style={{ zoom }}>
        {pages.map((src, i) => (
          <img key={src} src={src} className="preview-page" alt={`Página ${i + 1}`} draggable={false} loading="lazy" decoding="async" />
        ))}
      </div>
    </div>
  );
}
