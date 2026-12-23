import { Bot, HardDrive, Palette, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { inTauri } from "../api";
import type { Assistants } from "../mcp/useAssistants";
import type { ThemeChoice } from "../theme";
import type { DocSummary } from "../types";
import { AssistantsSettings } from "./AssistantsSettings";
import { Dialog } from "./Dialog";
import { StorageSettings } from "./StorageSettings";
import { ThemeSwitcher } from "./ThemeSwitcher";

interface Props {
  theme: ThemeChoice;
  onTheme: (v: ThemeChoice) => void;
  /** Ausente fora do aplicativo, onde assistentes não se conectam. */
  assistants?: Assistants;
  docs: DocSummary[];
  /** Id do documento aberto. */
  current?: string;
  onClose: () => void;
}

const TABS = [
  { id: "appearance", label: "Aparência", Icon: Palette },
  { id: "assistants", label: "Assistentes de IA", Icon: Bot },
  { id: "storage", label: "Armazenamento", Icon: HardDrive },
] as const;

/** Configurações do app. Cada mudança vale na hora. */
export function SettingsDialog({ theme, onTheme, assistants, docs, current, onClose }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("appearance");
  const tabs = TABS.filter((t) => (t.id !== "assistants" || assistants) && (t.id !== "storage" || inTauri));

  // As setas trocam de seção, e o Tab segue para o conteúdo dela.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === tab);
    const last = tabs.length - 1;
    const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = to < 0 ? last : to > last ? 0 : to;
    setTab(tabs[next].id);
    e.currentTarget.querySelectorAll("button")[next].focus();
  };

  return (
    <Dialog label="Configurações" size="settings" onClose={onClose}>
      <div className="modal-head">
        <h2>Configurações</h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="settings-body">
        <div className="settings-tabs" role="tablist" aria-label="Seções" aria-orientation="vertical" onKeyDown={onKeyDown}>
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`settings-${id}`}
              aria-selected={tab === id}
              aria-controls="settings-panel"
              tabIndex={tab === id ? 0 : -1}
              className="side-link"
              onClick={() => setTab(id)}
            >
              <Icon size={16} strokeWidth={1.6} /> {label}
            </button>
          ))}
        </div>
        <div key={tab} className="settings-panel" id="settings-panel" role="tabpanel" aria-labelledby={`settings-${tab}`}>
          {tab === "assistants" && assistants ? (
            <AssistantsSettings assistants={assistants} docs={docs} current={current} />
          ) : tab === "storage" ? (
            <StorageSettings />
          ) : (
            <>
              <h3 className="assist-title">Tema</h3>
              <ThemeSwitcher value={theme} onChange={onTheme} />
              <p className="field-hint">“Sistema” acompanha o tema do computador. O PDF e o Word não mudam.</p>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
