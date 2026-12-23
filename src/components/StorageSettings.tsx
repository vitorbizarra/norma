import { BrushCleaning, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { clearTemp, tempSize } from "../api";

const formatSize = (bytes: number) => {
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return "menos de 0,1 MB";
  const [value, unit] = mb < 1024 ? [mb, "MB"] : [mb / 1024, "GB"];
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: value < 10 ? 1 : 0 })} ${unit}`;
};

/** Mostra quanto os arquivos temporários ocupam e os apaga. */
export function StorageSettings() {
  const [size, setSize] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [freed, setFreed] = useState<number | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    tempSize().then(setSize, (e) => setError(`Não foi possível calcular o espaço: ${e}.`));
  }, []);

  const clear = async () => {
    setBusy(true);
    setError("");
    setFreed(null);
    try {
      const result = await clearTemp();
      setSize(result.left);
      setFreed(result.freed);
    } catch (e) {
      setError(`Não foi possível limpar: ${e}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h3 className="assist-title">Arquivos temporários</h3>
      <p className="muted update-text">Cache da janela e instaladores de atualizações antigas. O Norma recria o que precisar.</p>
      <div className="storage-card">
        <div>
          <strong className="storage-size">{size === null ? (error ? "—" : "Calculando…") : formatSize(size)}</strong>
          <span className="field-hint">em uso neste computador</span>
        </div>
        <button type="button" className="btn" aria-disabled={busy} onClick={() => !busy && clear()}>
          <BrushCleaning size={15} strokeWidth={1.6} /> {busy ? "Limpando…" : "Limpar"}
        </button>
      </div>
      <p className="storage-done" role="status">
        {freed !== null && (
          <>
            <Check size={15} /> {freed > 0 ? `Limpeza concluída: ${formatSize(freed)} a menos.` : "Não havia nada para liberar."}
          </>
        )}
      </p>
      {error && (
        <p className="update-text update-error" role="alert">
          {error}
        </p>
      )}
      <p className="field-hint">Seus documentos, o histórico de versões e as configurações não são apagados.</p>
    </>
  );
}
