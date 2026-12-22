import { Monitor, Moon, Sun } from "lucide-react";
import type { ThemeChoice } from "../theme";

const OPTIONS = [
  { id: "light", label: "Tema claro", Icon: Sun },
  { id: "dark", label: "Tema escuro", Icon: Moon },
  { id: "system", label: "Tema do sistema", Icon: Monitor },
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
          aria-label={label}
          title={label}
          onClick={() => onChange(id)}
        >
          <Icon size={16} strokeWidth={1.6} />
        </button>
      ))}
    </div>
  );
}
