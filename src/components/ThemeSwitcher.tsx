import { Monitor, Moon, Sun } from "lucide-react";
import type { ThemeChoice } from "../theme";

const OPTIONS = [
  { id: "light", label: "Claro", Icon: Sun },
  { id: "dark", label: "Escuro", Icon: Moon },
  { id: "system", label: "Sistema", Icon: Monitor },
] as const;

export function ThemeSwitcher({ value, onChange }: { value: ThemeChoice; onChange: (v: ThemeChoice) => void }) {
  return (
    <div className="theme-switcher" role="group" aria-label="Tema">
      {OPTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={value === id ? "is-active" : ""}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          <Icon size={16} strokeWidth={1.6} /> {label}
        </button>
      ))}
    </div>
  );
}
