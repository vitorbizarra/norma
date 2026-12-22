// Zoom do editor e da prévia: cada um tem o seu, porque a prévia pode ficar bem
// menor, para mostrar o trabalho inteiro.
import { useCallback, useEffect, useRef, useState } from "react";

const LEVELS = [0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2];
const MIN = { write: 0.5, preview: 0.25 };
export type ZoomView = keyof typeof MIN;

/** Rolagem que vale um nível: um clique da roda anda cerca de 100; a pinça do touchpad, poucos por vez. */
const WHEEL_STEP = 50;

/** `view` é a aba aberta, ou null quando ela não tem zoom ou há um diálogo por cima. */
export function useZoom(view: ZoomView | null) {
  const [zoom, setZoom] = useState({ write: 1, preview: 1 });

  const step = useCallback(
    (dir: 1 | -1) => {
      if (!view) return;
      setZoom((z) => {
        const levels = LEVELS.filter((l) => l >= MIN[view]);
        const i = levels.indexOf(z[view]) + dir;
        return { ...z, [view]: levels[Math.min(levels.length - 1, Math.max(0, i))] };
      });
    },
    [view],
  );
  const reset = useCallback(() => view && setZoom((z) => ({ ...z, [view]: 1 })), [view]);

  const rolled = useRef(0);
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      // Sem isto, a webview aplicaria o zoom dela, na interface inteira.
      e.preventDefault();
      const delta = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * 40;
      if (delta * rolled.current < 0) rolled.current = 0;
      rolled.current += delta;
      if (Math.abs(rolled.current) < WHEEL_STEP) return;
      step(rolled.current < 0 ? 1 : -1);
      rolled.current = 0;
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, [step]);

  return { zoom, step, reset };
}
