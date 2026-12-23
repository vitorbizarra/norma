import { Check } from "lucide-react";
import type { Palette, Theme, ThemeChoice } from "../theme";

type Mode = Theme["mode"];

const MODES: { id: ThemeChoice; label: string; minis: Mode[] }[] = [
  { id: "light", label: "Claro", minis: ["light"] },
  { id: "dark", label: "Escuro", minis: ["dark"] },
  { id: "system", label: "Sistema", minis: ["light", "dark"] },
];

const PALETTES: { id: Palette; label: string }[] = [
  { id: "default", label: "Padrão" },
  { id: "contrast", label: "Alto contraste" },
  { id: "soft", label: "Contraste suave" },
  { id: "protan", label: "Protanopia e deuteranopia" },
  { id: "tritan", label: "Tritanopia" },
];

/** Miniatura da janela do Norma, com as cores do tema que ela representa. */
function Mini({ mode, palette }: { mode: Mode; palette: Palette }) {
  return (
    <span className="theme-mini" data-theme={mode} data-palette={palette}>
      <span className="theme-mini-side">
        <i className="is-title" />
        <i />
        <i />
      </span>
      <span className="theme-mini-page">
        <i className="is-title" />
        <i />
        <i className="is-found" />
        <i className="is-added" />
        <i className="is-removed" />
      </span>
    </span>
  );
}

interface CardProps {
  label: string;
  selected: boolean;
  minis: Mode[];
  palette: Palette;
  onSelect: () => void;
}

function Card({ label, selected, minis, palette, onSelect }: CardProps) {
  return (
    <button type="button" aria-pressed={selected} onClick={onSelect}>
      <span className="theme-preview" aria-hidden="true">
        {minis.map((mode) => (
          <Mini key={mode} mode={mode} palette={palette} />
        ))}
      </span>
      <span className="theme-label">
        {label}
        {selected && <Check size={15} />}
      </span>
    </button>
  );
}

/** O modo (claro, escuro ou o do sistema) e, à parte, o conjunto de cores. */
export function ThemeSwitcher({ theme }: { theme: Theme }) {
  return (
    <>
      <h3 className="assist-title">Tema</h3>
      <div className="theme-switcher" role="group" aria-label="Tema">
        {MODES.map(({ id, label, minis }) => (
          <Card key={id} label={label} selected={theme.choice === id} minis={minis} palette={theme.palette} onSelect={() => theme.setChoice(id)} />
        ))}
      </div>
      <p className="field-hint">“Sistema” acompanha o tema do computador. O PDF e o Word não mudam.</p>

      <h3 className="assist-title">Cores</h3>
      <div className="theme-switcher" role="group" aria-label="Cores">
        {PALETTES.map(({ id, label }) => (
          <Card key={id} label={label} selected={theme.palette === id} minis={[theme.mode]} palette={id} onSelect={() => theme.setPalette(id)} />
        ))}
      </div>
      <p className="field-hint">
        Protanopia e deuteranopia são dificuldades para distinguir vermelho e verde; tritanopia, azul e amarelo. Nesses temas mudam as cores dos erros, das sugestões e da
        busca.
      </p>
    </>
  );
}
