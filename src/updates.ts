// Atualização do app: verifica ao abrir (se permitido) e instala só a pedido.
import { useCallback, useEffect, useRef, useState } from "react";
import { appVersion, checkUpdate, downloadUpdate, installUpdate, updatesAvailable, type UpdateInfo } from "./api";

const KEY = "norma.updates";

type Status = "idle" | "checking" | "latest" | "downloading" | "installing";

export interface Updates {
  /** Vazia quando o app não se atualiza (navegador, desenvolvimento, compilação própria). */
  version: string;
  status: Status;
  found: UpdateInfo | null;
  /** De 0 a 1; null enquanto o tamanho não é conhecido. */
  progress: number | null;
  error: string;
  /** Verificar ao abrir o app. */
  auto: boolean;
  setAuto: (v: boolean) => void;
  check: (silent?: boolean) => Promise<void>;
  install: () => Promise<void>;
}

/** `save` grava o documento aberto e diz se deu certo: sem isso, nada é instalado. */
export function useUpdates(save: () => Promise<boolean>): Updates {
  const [version, setVersion] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [found, setFound] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [auto, setAutoState] = useState(localStorage.getItem(KEY) !== "off");
  const started = useRef(false);

  const setAuto = (v: boolean) => {
    localStorage.setItem(KEY, v ? "on" : "off");
    setAutoState(v);
  };

  const check = useCallback(async (silent = false) => {
    setError("");
    setStatus("checking");
    try {
      const info = await checkUpdate();
      setFound(info);
      setStatus(info ? "idle" : "latest");
    } catch (e) {
      setStatus("idle");
      // Sem internet, a verificação ao abrir não incomoda.
      if (!silent) setError(`Não foi possível verificar: ${e}.`);
    }
  }, []);

  const install = async () => {
    setError("");
    setProgress(null);
    setStatus("downloading");
    try {
      await downloadUpdate(setProgress);
      setStatus("installing");
      // Salva depois de baixar: dá para continuar escrevendo durante o download.
      if (!(await save())) throw new Error("o documento aberto não pôde ser salvo");
      await installUpdate();
    } catch (e) {
      setStatus("idle");
      setError(`A atualização não foi instalada: ${e instanceof Error ? e.message : e}.`);
    }
  };

  useEffect(() => {
    // Uma vez por abertura, mesmo com o efeito repetido do modo estrito.
    if (started.current) return;
    started.current = true;
    updatesAvailable()
      .then(async (ok) => {
        if (!ok) return;
        setVersion(await appVersion());
        if (localStorage.getItem(KEY) !== "off") await check(true);
      })
      .catch(() => {});
  }, [check]);

  return { version, status, found, progress, error, auto, setAuto, check, install };
}
