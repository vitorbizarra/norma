import { Check } from "lucide-react";
import type { ThemeChoice } from "../theme";

const OPTIONS = [
  { id: "light", label: "Claro", minis: ["light"] },
  { id: "dark", label: "Escuro", minis: ["dark"] },
  { id: "system", label: "Sistema", minis: ["light", "dark"] },
] as const;

/** Miniatura da janela do Norma: o menu lateral e uma página. */
function Mini({ tone }: { tone: "light" | "dark" }) {
  return (
    <span className={`theme-mini ${tone}`}>
      <span className="theme-mini-side">
        <i />
        <i />
        <i />
      </span>
      <span className="theme-mini-page">
        <i />
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}

export function ThemeSwitcher({ value, onChange }: { value: ThemeChoice; onChange: (v: ThemeChoice) => void }) {
  return (
    <div className="theme-switcher" role="group" aria-label="Tema">
      {OPTIONS.map(({ id, label, minis }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          <span className="theme-preview" aria-hidden="true">
            {minis.map((tone) => (
              <Mini key={tone} tone={tone} />
            ))}
          </span>
          <span className="theme-label">
            {label}
            {value === id && <Check size={15} />}
          </span>
        </button>
      ))}
    </div>
  );
}
