import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { inTauri, renderPages } from "../api";
import type { ExportModel } from "../export/model";

/** Ponto de leitura: um lugar da página e a altura da tela em que ele está. */
interface Anchor {
  page: number;
  /** Posição dentro da página, de 0 (topo) a 1 (pé). */
  at: number;
  /** Distância do topo da área visível, em px. */
  top: number;
  /** Posição do ponteiro, quando a âncora veio dele. */
  pointer?: string;
}

/**
 * Mantém na tela a página que está sendo lida quando a grade muda de forma: pelo
 * zoom, pela janela ou pelo menu lateral. Só a rolagem do usuário troca o ponto
 * de leitura, então diminuir e aumentar o zoom volta ao mesmo lugar.
 */
function useReadingPlace(zoom: number, count: number) {
  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<Anchor | null>(null);
  /** Rolagem deixada por `restore`, para não a confundir com a do usuário. */
  const restored = useRef(-1);

  const pages = () => Array.from(scroller.current?.querySelectorAll<HTMLElement>(".preview-page") ?? []);

  const restore = useCallback(() => {
    const el = scroller.current;
    const a = anchor.current;
    const page = a && pages()[a.page];
    if (!el || !a || !page) return;
    const box = page.getBoundingClientRect();
    el.scrollTop += box.top + box.height * a.at - el.getBoundingClientRect().top - a.top;
    // Página mais larga que a janela: mostra o meio, onde está o texto.
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    restored.current = el.scrollTop;
  }, []);

  /** Guarda a primeira página da linha que está no meio da tela. */
  const mark = useCallback(() => {
    const el = scroller.current;
    if (!el || Math.abs(el.scrollTop - restored.current) < 1) return;
    restored.current = -1;
    const top = el.clientHeight / 2;
    const line = el.getBoundingClientRect().top + top;
    const list = pages();
    const found = list.findIndex((p) => p.getBoundingClientRect().bottom >= line);
    const page = found < 0 ? list.length - 1 : found;
    if (page < 0) return;
    const box = list[page].getBoundingClientRect();
    anchor.current = { page, at: Math.min(1, Math.max(0, (line - box.top) / box.height)), top };
  }, []);

  useLayoutEffect(restore, [zoom, restore]);
  useLayoutEffect(() => {
    if (count && !anchor.current) mark();
  }, [count, mark]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // Com Ctrl + roda, o zoom acontece em volta da página sob o ponteiro.
    const onWheel = (e: WheelEvent) => {
      const pointer = `${e.clientX},${e.clientY}`;
      if (!(e.ctrlKey || e.metaKey) || anchor.current?.pointer === pointer) return;
      const target = e.target as HTMLElement;
      const page = pages().indexOf(target);
      if (page < 0) return;
      const box = target.getBoundingClientRect();
      anchor.current = { page, at: (e.clientY - box.top) / box.height, top: e.clientY - el.getBoundingClientRect().top, pointer };
    };
    const resized = new ResizeObserver(restore);
    resized.observe(el);
    el.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      resized.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, [restore]);

  return { scroller, mark };
}

/** Páginas exatamente como vão para o PDF, diagramadas pelo Typst. */
export function PreviewPanel({ model, zoom }: { model: ExportModel; zoom: number }) {
  const [pages, setPages] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const urls = useRef<string[]>([]);
  const json = JSON.stringify(model);
  const { scroller, mark } = useReadingPlace(zoom, pages.length);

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
    <div ref={scroller} className="preview-scroll" onScroll={mark}>
      <div className="preview-status" aria-live="polite">
        <span>{busy ? "Diagramando…" : pages.length ? `${pages.length} ${pages.length === 1 ? "página" : "páginas"}` : ""}</span>
      </div>
      {error && <div className="empty">{error}</div>}
      <div className="preview-pages" style={{ "--zoom": zoom } as React.CSSProperties}>
        {pages.map((src, i) => (
          <img key={src} src={src} className="preview-page" alt={`Página ${i + 1}`} draggable={false} loading="lazy" decoding="async" />
        ))}
      </div>
    </div>
  );
}
